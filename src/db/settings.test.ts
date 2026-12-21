import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { setAccountBalanceHidden } from './settings';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('account balance visibility', () => {
  it('hides and shows individual accounts independently', async () => {
    await Promise.all([
      setAccountBalanceHidden('asset-one', true),
      setAccountBalanceHidden('asset-two', true),
    ]);
    await setAccountBalanceHidden('asset-one', false);

    expect((await db.settings.get('hiddenBalanceAccountIds'))?.value).toEqual(['asset-two']);
  });
});
