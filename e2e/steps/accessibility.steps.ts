import { assertNoBarriers } from '../screenplay/accessibility';
import { Then } from '../screenplay/fixtures';
import { BarriersOnScreen } from '../screenplay/questions';

Then(
  '{word} finds no accessibility barriers on the screen',
  async ({ actorCalled }, person: string) => {
    assertNoBarriers(`What ${person} sees`, await actorCalled(person).answer(BarriersOnScreen));
  },
);
