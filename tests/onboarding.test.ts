import test from 'node:test';
import assert from 'node:assert/strict';
import { ONBOARDING_KEY, onboardingSeen, completeOnboarding, photoPickerIssue } from '../src/app/features/gallery/onboarding.ts';

test('first-use education is optional and persisted without touching project storage', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key:string) => data.get(key) ?? null, setItem: (key:string, value:string) => void data.set(key,value) };
  assert.equal(onboardingSeen(storage), false);
  completeOnboarding(storage);
  assert.equal(data.get(ONBOARDING_KEY), 'seen');
  assert.equal(onboardingSeen(storage), true);
  assert.deepEqual([...data.keys()], [ONBOARDING_KEY]);
});
test('restricted preference storage cannot block onboarding completion or project access', () => {
  const storage = { getItem: () => { throw new Error('Storage disabled'); }, setItem: () => { throw new Error('Storage disabled'); } };
  assert.doesNotThrow(() => completeOnboarding(storage));
  assert.equal(onboardingSeen(storage), true);
});
test('provider access failure is specific, offers retry and never demands broad permission', () => {
  const denied = photoPickerIssue({code:'ACCESS_DENIED'});
  assert.match(denied.title,/acceso/);
  assert.match(denied.detail,/volver a seleccionarlo/);
  assert.match(denied.detail,/no hace falta conceder acceso/);
  assert.notEqual(photoPickerIssue(new Error('provider failure')).title, denied.title);
  assert.match(photoPickerIssue(undefined).detail,/continuar sin foto/);
});
