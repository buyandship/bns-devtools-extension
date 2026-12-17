# Test Shipments card

Added 2026-11-18. It replaces a two-tool chore: declaring a shipment by
hand at `/account/v2020/shipments/new`, then POSTing
`/api/tests/shipments/<tracking number>` with `{"weight","status"}` from
Postman to stand in for the warehouse. An action card behind developer
options (`settings-menu.md`): no toggle, absent from `renderHero()`. Terms are in
`GLOSSARY.md`.

## Two actions, each with its own fields

**Create new** declares a shipment and then sets its status and weight;
**Update existing** sets the status and weight of one that exists, named
by its tracking number. Each has its own status and weight. The first
prototypes shared one pair between both and were dropped for it: neither
action owned its fields, so nothing in the layout told them apart, and
updating a shipment to `bns_complete` silently changed what the next
create made.

Create's fields are a preset — warehouse, status, weight, kept per site
(`shipPrefs`, keyed by the tab's host). Update's start from the shipment
it is aimed at: one step on along the lifecycle (`nextShipmentStatus`),
at the weight it has.

## Layout

Chosen 2026-11-18 over three rounds on branch `prototype/test-shipments`.
A `Create new | Update existing` switch at the top of the body, one
action on screen at a time, plus **＋ new** in the card's row, which
creates whatever the Create tab holds — card folded or open, whichever
tab is showing. The switch won on telling the actions apart, the row
button on creating without unfolding; the cross keeps both. So two
buttons create (＋ new and the Create tab's): without its own, the Create
tab is a form with no button.

The status line always says what ＋ new will make (`→ bns_warehouse ·
1lb`), since the card may be folded when it is clicked. The tracking
number therefore isn't there: it is copied from ⧉ beside the Update
field. After a create the switch does not flip by itself; the new
shipment is already in the Update field.

Tried and dropped: one shared form; a box per action (twice the height);
a list of shipments with a status dropdown per row, and a board of status
buttons (both act on a single pick — a stray scroll sends a request and
reloads the tab — and both show a remembered status as if current); the
row button over a preset folded behind a "change" link (hid what Create
does).

## What it sends

`shipmentRequests` in `site-scope.js` builds both requests;
`test_site_scope.js` pins them.

- Create: `POST /api/shipments` with canned contents — one "Test item",
  price 100, quantity 1, the market's first declaration category,
  consolidate type, no insurance, tracking number `AAA_` + 9 digits (the
  prefix only marks it as made up). The one real choice is the warehouse:
  it decides consolidation group and currency. Then, unless the status is
  `publish`, the request below. A shipment at `publish` has not been
  weighed, so its weight field is off.
- Update: `POST /api/tests/shipments/<tracking number>` with
  `{"weight","status"}`. The weight is in lb, the unit the member centre
  shows it in (`ShipmentItemCard.vue`); the card said kg until 2026-11-19.

Checked against `test-tw` 2026-11-18: the test endpoint lives only in the
backend (no frontend repo mentions it), is keyed by tracking number
rather than the shipment's numeric id, answers 404 for an unknown one,
and **stores any status and any weight it is sent without checking**.
Hence a status dropdown (`SHIPMENT_STATUSES`, all eight) and a weight
check in the card rather than free text — a raw JSON box was considered
and left out for the same reason. The declaration needs no
`declaration_extras`; the backend answers "no" for them.

Global has no declaration to make: its settings say
`shipping.user_create_shipment: "no"` and list no category, and the member
centre closes `/shipments/new` on that flag (seen 2026-12-17, the only one
of the 14 staging markets). Create reads the flag and says the market
doesn't let members declare, rather than "no item category", which read as
a fault. Update still works there. Whether the backend would take a
declaration sent anyway wasn't tried.

The warehouses, the category and that flag come from the market's public
`/api/settings`, read when the popup opens — but not while the card is
hidden, or every popup over a staging tab would run a script in
it.

## Sent from inside the tab

`bg.js` `inTab` runs the requests in the tab with
`chrome.scripting.executeScript`: same origin as the site's own calls, so
they carry that tab's login — an incognito tab's own jar, which nothing
sent from the popup or the worker would — and the Basic Auth the browser
holds, and on localhost they go through the dev server's `/api` proxy.
The card acts as whoever the tab is logged in as: no account picker, no
login check up front (a logged-out tab gets the server's "Unauthorized"
in the status slot). `test_shipments.e2e.js` checks the incognito case
against a stub.

The run is `bg.js` `shipmentJob`, not the popup's: the popup dies on
blur, and a click on the page mid-run would skip the reload and forget a
shipment just declared. Whatever reached the server is remembered and
the tab reloaded — including a create whose status change failed, which
exists at `publish` and is reported as declared but not set.

A tab is named by id, so each job carries the origin the popup unlocked
the card for and the injected code checks it against its own document
before sending (review 2026-11-18): a tab that has since moved to
production would otherwise get a real declaration on a real account.
And success is the API's `{ data }` envelope, not a 2xx alone — a dev
server that isn't the member centre, or a redirect to a login page,
answers 200 with HTML. The envelope was confirmed on `test-tw` for all
three endpoints; a market whose test endpoint answers without one would
show a failure that wasn't.

Responses are parsed in the worker, not the page: a script result
crosses with its object keys sorted, which loses the order the site
lists its warehouses in.

## Remembered shipments

`shipMade`: per host, the last ten the card created or updated, newest
first, with the status and weight it last gave each. The Update field
opens at the newest, and a remembered number typed or pasted there
brings its status and weight — the site may have moved a shipment since,
so the card never shows one's status as fact. No suggestions list: most
Update runs are on the shipment just made, and a datalist filters itself
to what the field holds, so beside a filled-in number it offered only
that one and read as a broken dropdown. Any other number is pasted. A
list fetched from the account was left out: it costs a request per
status on every open, and with ＋ new most runs never pick a shipment.

## Scope

Staging (`test-*`) and localhost; locked elsewhere, production included
— the test endpoint isn't there. The locked row says "localhost · test-*
only": "staging · localhost only" doesn't fit beside the name and its ⓘ.

Shipments only. Orders, buy-for-me requests and credits can be created
from the frontend but nothing there moves their state; they wait on a
backend test endpoint for each.
