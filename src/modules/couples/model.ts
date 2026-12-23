/** The same rule as `app.is_couples_ministry` in the database. */
export const isCouplesDepartment = (code: string) => /^(fianc|mariage|marriage|couple)/.test(code);
