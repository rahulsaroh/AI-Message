import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTravelDeliveryDetails } from './travelParser';

test('extracts flight number, PNR, route, departure time, and gate', () => {
  const res = extractTravelDeliveryDetails(
    'Flight UA 892 SFO to DEL confirmed. PNR: H7K2QP. Departs at 7:45 PM, Gate G12. Status: on time.',
    'United Airlines'
  );
  assert.ok(res);
  assert.equal(res.kind, 'flight');
  assert.equal(res.code, 'UA 892');
  assert.equal(res.pnr, 'H7K2QP');
  assert.equal(res.route, 'SFO → DEL');
  assert.equal(res.time, '7:45 PM');
  assert.equal(res.gateOrPlatform, 'Gate G12');
});

test('extracts parcel delivery courier, tracking code, and status', () => {
  const res = extractTravelDeliveryDetails(
    'FedEx package tracking ID 789456123012 is out for delivery today.',
    'FedEx Alerts'
  );
  assert.ok(res);
  assert.equal(res.kind, 'delivery');
  assert.equal(res.carrier, 'FedEx');
  assert.equal(res.code, '789456123012');
  assert.equal(res.status, 'out for delivery');
});

test('extracts train number, PNR, and platform', () => {
  const res = extractTravelDeliveryDetails(
    'Train 12951 booking ref AB12345 departs at 4:55 PM from Platform 3.',
    'IRCTC'
  );
  assert.ok(res);
  assert.equal(res.kind, 'train');
  assert.equal(res.code, 'Train 12951');
  assert.equal(res.pnr, 'AB12345');
  assert.equal(res.gateOrPlatform, 'Platform 3');
});

test('ignores ordinary personal messages', () => {
  assert.equal(extractTravelDeliveryDetails('Hey, want to grab coffee later?', 'Mom'), null);
});
