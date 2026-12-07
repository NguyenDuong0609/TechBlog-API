import { isValidCronExpression } from '../utils/cron-expression.util';

describe('isValidCronExpression', () => {
	it.each(['*/5 * * * *', '0 3 * * *', '15 8 1-15 1,6 1-5'])(
		'accepts a valid five-field expression: %s',
		(expression) => {
			expect(isValidCronExpression(expression)).toBe(true);
		},
	);

	it.each(['* * * *', '60 * * * *', '*/0 * * * *', '1-65 * * * *'])(
		'rejects an invalid expression: %s',
		(expression) => {
			expect(isValidCronExpression(expression)).toBe(false);
		},
	);
});
