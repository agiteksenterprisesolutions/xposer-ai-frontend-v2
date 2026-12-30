import { describe, it, expect } from 'vitest';
import { answerErrors } from '../errors';

describe('answers refused by the server', () => {
  it('places 422 INVALID_OPTION under each question, like invalid_answers (XPAI-267)', () => {
    const err = { response: { status: 422, data: { detail: { code: 'INVALID_OPTION', errors: { improper_benefit: 'Choose one of the options.' } } } } };
    expect(answerErrors(err).fields).toEqual({ improper_benefit: 'Choose one of the options.' });
  });

  it('still reads 400 invalid_answers', () => {
    const err = { response: { status: 400, data: { detail: { code: 'invalid_answers', message: 'Some answers need fixing.', errors: { amount: 'Enter a number.' } } } } };
    expect(answerErrors(err).fields).toEqual({ amount: 'Enter a number.' });
  });
});
