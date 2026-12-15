# BPMKTG-Website

## The tutorial registry stays current

The portal and HQ have a guided tutorial. Every step lives in one file,
`src/data/tutorial.ts`, and points at an element that carries
`data-tour="<step id>"`.

Any change that adds, moves or removes a client-facing or HQ feature
updates the registry in the same change:

- **Added a feature:** add one registry entry and put `data-tour="<id>"`
  on the element (in script: `el.dataset.tour = '<id>'`, as a literal).
- **Moved or renamed one:** keep the attribute on the element that now
  holds the feature, and update the entry's page if it changed tabs.
- **Removed one:** remove the entry and the attribute together.

A feature with an info icon also carries `info: true` (or `infoOnly: true`
as well, when it is not a walkthrough step) and calls
`tourSlot('<id>')` where the icon goes: in its heading, or beside the
thing, never inside a link or a button. Remove that call with the rest
when the feature goes.

All tutorial words live in the registry, never in a component. Words
not yet written start with `Placeholder`.

`npm run test:tour` (part of `npm test`) fails when a step has no
attribute, an attribute has no step, an info icon has no place to go, or a launch switch
(`TOUR_LAUNCHED`) is on while any step is still placeholder text. Do
not turn a launch switch on unless Mason asks for it.

The tutorial only points and explains. It never clicks, saves, ticks,
moves or uploads anything, and it records nothing for an admin viewing
a client's portal.
