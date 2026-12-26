import { buildProperties, normaliseUrl, textObjects, missingRequired, formForClient, clientFill } from '../.tmp-intake-lib.mjs';
let pass = 0, fail = 0;
const is = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, '\n       got ', g, '\n       want', w); }
};

// URL normalisation
is('url: adds scheme', normaliseUrl('instagram.com/x'), 'https://instagram.com/x');
is('url: keeps scheme', normaliseUrl('https://a.com/b'), 'https://a.com/b');
is('url: bare word rejected', normaliseUrl('soundcloud'), null);
is('url: blank rejected', normaliseUrl('   '), null);

// Chunking at Notion's 2000-char limit
const long = 'x'.repeat(4500);
const chunks = textObjects(long);
is('chunk: count', chunks.length, 3);
is('chunk: sizes', chunks.map(c => c.text.content.length), [2000, 2000, 500]);

// Property building
const props = buildProperties({
  'Artist Name': 'Sean Comma',
  'Your Name': 'Sean C',
  'Email': 'sean@example.com',
  'Phone': '',                                   // empty -> omitted
  'Best Way to Reach You': 'Text',               // allowed select
  'Shows per month (average)': 'nonsense',       // bad select -> omitted
  'Events you are targeting': ['Clubs', 'Hacked'], // filtered
  'Link to your footage folder': 'drive.google.com/f/1',
  'Instagram': 'not a url at all',               // unsalvageable -> fallback
  'Other links': 'soundcloud.com/x',
  'Home City': '   ',                            // whitespace -> omitted
});

is('title type', props['Artist Name'], { title: [{ type: 'text', text: { content: 'Sean Comma' } }] });
is('email type', props['Email'], { email: 'sean@example.com' });
is('empty phone omitted', 'Phone' in props, false);
is('whitespace omitted', 'Home City' in props, false);
is('valid select kept', props['Best Way to Reach You'], { select: { name: 'Text' } });
is('invalid select omitted', 'Shows per month (average)' in props, false);
is('multi_select filtered', props['Events you are targeting'], { multi_select: [{ name: 'Clubs' }] });
is('url normalised', props['Link to your footage folder'], { url: 'https://drive.google.com/f/1' });
is('bad url not written as url', 'Instagram' in props, false);
is('bad url salvaged into Other links',
   props['Other links'].rich_text[0].text.content,
   'soundcloud.com/x\nInstagram: not a url at all');

// ── The step 6 platform links ──────────────────────────────────
// Every one is a Notion url property, so all three paths matter:
// already-valid, missing scheme, and unsalvageable.
const links = buildProperties({
  'Instagram': 'https://instagram.com/seancomma',
  'TikTok': 'tiktok.com/@seancomma',
  'Threads': 'threads.net/@seancomma',
  'X (Twitter)': 'https://x.com/seancomma',
  'YouTube': 'youtube.com/@seancomma',
  'Spotify': 'https://open.spotify.com/artist/abc',
  'Apple Music': 'music.apple.com/artist/seancomma',
  'SoundCloud': 'soundcloud.com/seancomma',
});

is('threads: scheme prepended', links['Threads'], { url: 'https://threads.net/@seancomma' });
is('x (twitter): kept as given', links['X (Twitter)'], { url: 'https://x.com/seancomma' });
is('apple music: scheme prepended', links['Apple Music'], { url: 'https://music.apple.com/artist/seancomma' });
is('soundcloud: scheme prepended', links['SoundCloud'], { url: 'https://soundcloud.com/seancomma' });
is('tiktok still fine alongside', links['TikTok'], { url: 'https://tiktok.com/@seancomma' });

// Unsalvageable values go to Other links rather than failing the write.
const badLinks = buildProperties({
  'Threads': 'my threads handle',
  'X (Twitter)': '@seancomma',
  'Apple Music': 'ask me',
  'SoundCloud': 'soundcloud',          // bare word, no dot
  'Other links': 'Bandcamp: example',
});

is('bad platform links are not written as urls',
   ['Threads', 'X (Twitter)', 'Apple Music', 'SoundCloud'].some(k => k in badLinks),
   false);
is('bad platform links salvaged into Other links',
   badLinks['Other links'].rich_text[0].text.content,
   'Bandcamp: example\nThreads: my threads handle\nX (Twitter): @seancomma\nApple Music: ask me\nSoundCloud: soundcloud');

is('empty platform links omitted',
   Object.keys(buildProperties({ 'Threads': '', 'SoundCloud': '   ' })).length, 0);

// ── The access step (step 7) ───────────────────────────────────
// The multi_select is the risk here: an unknown option would make
// Notion create a brand new option from whatever was posted, so the
// allow-list has to hold against junk arriving alongside real picks.
const access = buildProperties({
  "Access I've granted": [
    'Instagram + Facebook (Meta Business Suite)',
    'Spotify for Artists',
  ],
  'Need help with access?': "Could not find Permissions in YouTube Studio.",
});

is('access: valid multi_select options kept',
   access["Access I've granted"],
   { multi_select: [
     { name: 'Instagram + Facebook (Meta Business Suite)' },
     { name: 'Spotify for Artists' },
   ] });

is('access: help note written as rich_text',
   access['Need help with access?'],
   { rich_text: [{ type: 'text', text: { content: 'Could not find Permissions in YouTube Studio.' } }] });

is('access: unknown options dropped, valid ones survive',
   buildProperties({
     "Access I've granted": ['YouTube', 'Myspace', 'X', '<script>'],
   })["Access I've granted"],
   { multi_select: [{ name: 'YouTube' }, { name: 'X' }] });

is('access: all-unknown multi_select omitted entirely',
   "Access I've granted" in buildProperties({ "Access I've granted": ['Myspace'] }),
   false);

is('access: nothing checked omits the property',
   "Access I've granted" in buildProperties({ "Access I've granted": [] }),
   false);

is('access: a single checkbox arrives as a bare string',
   buildProperties({ "Access I've granted": 'SMS platform' })["Access I've granted"],
   { multi_select: [{ name: 'SMS platform' }] });

is('access: blank help note omitted',
   'Need help with access?' in buildProperties({ 'Need help with access?': '   ' }),
   false);

is('access: long help note chunked at 2000',
   buildProperties({ 'Need help with access?': 'y'.repeat(2500) })['Need help with access?']
     .rich_text.map(c => c.text.content.length),
   [2000, 500]);

// ── Required-field validation ──────────────────────────────────
// A complete, valid submission for the eight required fields.
const complete = {
  'Artist Name': 'Sean Comma',
  'Your Name': 'Sean C',
  'Email': 'sean@example.com',
  'In one sentence, what is your project about?': 'Bass music with a message.',
  'Who is your ideal fan?': 'Festival regulars in their twenties.',
  'Footage you already have': ['Live show footage', 'Photos'],
  'How often do you post right now?': 'Weekly',
  'What does a win look like in 90 days?': 'A real audience.',
};

is('required: complete submission passes', missingRequired(complete), []);

is('required: all eight reported when empty',
   missingRequired({}).length, 8);

is('required: blank string counts as missing',
   missingRequired({ ...complete, 'Who is your ideal fan?': '   ' }),
   ['Who is your ideal fan?']);

// The multi_select cases are the ones the old string-only check got wrong.
is('required: empty multi_select missing',
   missingRequired({ ...complete, 'Footage you already have': [] }),
   ['Footage you already have']);

is('required: single-value multi_select accepted as a bare string',
   missingRequired({ ...complete, 'Footage you already have': 'Photos' }),
   []);

is('required: multi_select of junk does not satisfy',
   missingRequired({ ...complete, 'Footage you already have': ['Nonsense'] }),
   ['Footage you already have']);

is('required: select must be a real option',
   missingRequired({ ...complete, 'How often do you post right now?': 'Occasionally' }),
   ['How often do you post right now?']);

is('required: optional fields never reported',
   missingRequired({ ...complete, 'Phone': '', 'Distributor': '' }), []);

// Neither access field is required, so neither may ever block a send.
is('required: access fields never reported',
   missingRequired({ ...complete, "Access I've granted": [], 'Need help with access?': '' }), []);

// Reported by label, which is what the person actually sees.
is('required: reported by label not property',
   missingRequired({ ...complete, 'Artist Name': '' }), ['Artist name']);

// ── which form a client gets ────────────────────────────────────
// One engine, many forms. The Clients row decides: Client Type, then
// Tier. No row is the artist form, which is what every link there has
// ever been opens.
const clientPage = (type, o = {}) => ({ id: 'client-1', properties: {
  'Client Type': { type: 'select', select: type ? { name: type } : null },
  Tier: { type: 'select', select: o.tier ? { name: o.tier } : null },
  Instagram: { type: 'url', url: o.instagram ?? null },
  TikTok: { type: 'url', url: o.tiktok ?? null },
} });
const artistForm = formForClient(null);
const gymForm = formForClient(clientPage('Cheer Gym'));
is('form: no client row is the artist form', [artistForm.id, artistForm.database], ['artist', 'e992eaab-da11-4c65-bcda-b6a40a1db965']);
is('form: a row with no Client Type is the artist form', formForClient(clientPage(null)).id, 'artist');
is('form: an artist on any tier gets the artist form, until a tier has its own',
   [formForClient(clientPage('Artist', { tier: 'Tier 3 · Fan Growth Engine' })).id, formForClient(clientPage(null, { tier: 'Teardown' })).id], ['artist', 'artist']);
is('form: a cheer gym gets the gym form, in its own database',
   [gymForm.id, gymForm.database !== artistForm.database, /^[0-9a-f-]{36}$/.test(gymForm.database)], ['cheer-gym', true, true]);
is('form: a Client Type nobody has heard of is the artist form', formForClient(clientPage('Dance Studio')).id, 'artist');
is('form: the artist form is the one this file has always tested', buildProperties({ 'Artist Name': 'A' }, artistForm), buildProperties({ 'Artist Name': 'A' }));

// ── the gym form ────────────────────────────────────────────────
const gymComplete = {
  'Gym Name': 'Rebelz Cheer', 'Your Name': 'Sam', Email: 'sam@example.com', Teams: 'Senior Elite, Level 4',
  'Competition Schedule': 'Jan 10, Winter Classic, Dallas', 'Posting Frequency': 'Weekly',
  'Footage You Have': ['Photos'], 'Media Release Status': 'Not sure', 'Win in 90 Days': 'More tryout signups',
};
is('gym: complete passes', missingRequired(gymComplete, gymForm), []);
is('gym: what is required, by the label she sees', missingRequired({}, gymForm),
   ['Gym name', 'Your name', 'Email', 'Your teams, with level and age division', 'Competitions this season (date, event, city)',
    'How often the gym posts right now', 'Footage you already have', 'Media releases on file', 'What does a win look like in 90 days?']);
is('gym: an artist\'s answers do not satisfy it', missingRequired(complete, gymForm).includes('Gym name'), true);
is('gym: and a gym\'s answers do not satisfy the artist form', missingRequired(gymComplete).includes('Artist name'), true);
const gymProps = buildProperties({ ...gymComplete, Instagram: 'instagram.com/rebelzcheer', YouTube: 'youtube',
  'Naming and Tagging Rules': ['First names only', 'Made up'], 'Artist Name': 'not a gym field', 'Other Accounts': 'Team account' }, gymForm);
is('gym: the name is the title', gymProps['Gym Name'].title[0].text.content, 'Rebelz Cheer');
is('gym: a link gets its scheme', gymProps.Instagram.url, 'https://instagram.com/rebelzcheer');
is('gym: a link that will not parse is kept under Other accounts, not lost', gymProps['Other Accounts'].rich_text[0].text.content, 'Team account\nYouTube: youtube');
is('gym: only real options are written', gymProps['Naming and Tagging Rules'].multi_select.map((o) => o.name), ['First names only']);
is('gym: a field from another form is not written at all', 'Artist Name' in gymProps, false);
is('gym: no column name is long enough for Notion to refuse, and none repeats',
   [gymForm.steps.flatMap((st) => st.fields).every((f) => f.prop.length <= 40), new Set(gymForm.steps.flatMap((st) => st.fields).map((f) => f.prop)).size === gymForm.steps.flatMap((st) => st.fields).length], [true, true]);
is('gym: no option has a comma in it, which Notion will not take',
   gymForm.steps.flatMap((st) => st.fields).flatMap((f) => f.options ?? []).filter((o) => o.includes(',')), []);

// ── what a form fills in on the Clients row ─────────────────────
is('fill: the gym form fills an empty Instagram and TikTok', clientFill(gymForm, clientPage('Cheer Gym'), { Instagram: { url: 'https://instagram.com/r' }, TikTok: { url: 'https://tiktok.com/@r' } }),
   { Instagram: { url: 'https://instagram.com/r' }, TikTok: { url: 'https://tiktok.com/@r' } });
is('fill: never over what is already on the row', clientFill(gymForm, clientPage('Cheer Gym', { instagram: 'https://instagram.com/ours' }), { Instagram: { url: 'https://instagram.com/r' }, TikTok: { url: 'https://tiktok.com/@r' } }),
   { TikTok: { url: 'https://tiktok.com/@r' } });
is('fill: nothing answered is nothing filled', clientFill(gymForm, clientPage('Cheer Gym'), {}), {});
is('fill: the artist form still fills no link on the Clients row', clientFill(artistForm, clientPage(null), { Instagram: { url: 'https://instagram.com/a' } }), {});

// ── where they keep their footage ───────────────────────────────
const storagePage = (select = null, other = []) => ({ id: 'c1', properties: {
  'Footage Storage': { type: 'select', select }, 'Footage Storage (Other)': { type: 'rich_text', rich_text: other } } });
const viaOther = buildProperties({ 'Where do you keep your footage?': 'Other', 'Other storage service': ' Frame.io ' });
is('footage: the answer and the named service are both written to the intake row',
   [viaOther['Where do you keep your footage?'], viaOther['Other storage service'].rich_text[0].text.content],
   [{ select: { name: 'Other' } }, 'Frame.io']);
is('footage: a service typed and then abandoned for Dropbox is not saved',
   Object.keys(buildProperties({ 'Where do you keep your footage?': 'Dropbox', 'Other storage service': 'Frame.io' })),
   ['Where do you keep your footage?']);
is('footage: an answer that is not one of the three is not written', 'Where do you keep your footage?' in buildProperties({ 'Where do you keep your footage?': 'iCloud' }), false);
is('footage: it is not a required question', missingRequired({ 'Where do you keep your footage?': '' }).includes('Where do you keep your footage?'), false);
is('footage: copied to an empty Clients row, service name with it',
   clientFill(artistForm, storagePage(), viaOther),
   { 'Footage Storage': { select: { name: 'Other' } }, 'Footage Storage (Other)': { rich_text: viaOther['Other storage service'].rich_text } });
is('footage: never over an answer already on the Clients row, and the service name does not go alone',
   clientFill(artistForm, storagePage({ name: 'Dropbox' }), viaOther), {});
is('footage: a Clients table without the fields is left alone', clientFill(artistForm, clientPage(null), viaOther), {});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
