const FIELD_RANGES: ReadonlyArray<readonly [number, number]> = [
	[0, 59],
	[0, 23],
	[1, 31],
	[1, 12],
	[0, 7],
];

export function isValidCronExpression(value: string): boolean {
	const fields = value.trim().split(/\s+/);
	return (
		fields.length === FIELD_RANGES.length &&
		fields.every((field, index) => isValidField(field, ...FIELD_RANGES[index]))
	);
}

function isValidField(field: string, min: number, max: number): boolean {
	if (!field) return false;

	return field.split(',').every((part) => {
		const segments = part.split('/');
		if (segments.length > 2) return false;

		const [range, step] = segments;
		if (step !== undefined) {
			const parsedStep = Number(step);
			if (!Number.isInteger(parsedStep) || parsedStep < 1 || parsedStep > max) {
				return false;
			}
		}

		if (range === '*') return true;

		const bounds = range.split('-');
		if (bounds.length > 2 || !bounds.every((bound) => /^\d+$/.test(bound))) {
			return false;
		}

		const start = Number(bounds[0]);
		const end = bounds.length === 2 ? Number(bounds[1]) : start;
		return (
			start >= min && start <= max && end >= min && end <= max && start <= end
		);
	});
}
