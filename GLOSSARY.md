# BNS DevTools

Testing tools for Buyandship's sites, in a Chrome extension. These are the
words its cards and docs use for the things they act on.

## Language

**Shipment**:
A parcel a member has declared to a Buyandship warehouse, followed from its
declaration until it is delivered as part of an order.
_Avoid_: Order, parcel, package

**Tracking number**:
The courier's number a member enters when declaring a shipment. It is how a
shipment is named to the test endpoint.
_Avoid_: Shipment id (the site's own numeric id, a different thing)

**Shipment status**:
Where a shipment is on its way: declared, at the overseas warehouse, in
transit, being sorted, ready to consolidate or complete — or one of two side
states, unclaimed and problem.
_Avoid_: State, stage

**Order**:
The delivery a member checks out for one or more shipments that are ready to
consolidate. A shipment is never an order.
_Avoid_: Consolidation, delivery

**Test shipment**:
A shipment with made-up contents, declared by the Test Shipments card rather
than through the site's form.
_Avoid_: Fake order, mock shipment

**Test endpoint**:
A backend route, absent from production, that sets a shipment's status and
weight directly, standing in for the warehouse.
_Avoid_: Tests API, mock API
