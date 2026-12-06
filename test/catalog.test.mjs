import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchPublishedPlaces } from '../server/catalog.mjs';

test('searches all published plans in the selected city regardless of map position', async () => {
  const places = Array.from({ length: 12 }, (_, i) => ({ id: String(i), citySlug: 'almaty', title: 'Школа ' + i,
    address: 'Дальняя улица', center: [76.8, 43.35] })).concat({ id: 'other', citySlug: 'astana', title: 'Школа в Астане' });
  const load = id => places.find(place => place.id === id);
  const args = { q: 'ДАЛЬНЯЯ ШКОЛА', city: 'almaty', lang: 'ru', center: '76.945,43.245' };
  const ids = places.map(place => place.id);
  const first = await searchPublishedPlaces(ids, { ...args, page: 1 }, load);
  assert.equal(first.items.length, 10);
  assert.equal(first.more, true);
  const second = await searchPublishedPlaces(ids, { ...args, page: 2 }, load);
  assert.deepEqual(second.items.map(place => place.id), ['10', '11']);
  assert.equal(second.more, false);
  assert.deepEqual((await searchPublishedPlaces(ids, { q: '', city: 'astana', page: 1 }, load)).items.map(place => place.id), ['other']);
});
