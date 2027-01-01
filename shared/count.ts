// How the office writes a number of tokens, on the page and in what the server says
export const count = (n: number) => n < 1000 ? String(n) : n < 999500 ? Math.round(n / 1000) + 'k' : n < 999950000 ? (n / 1e6).toFixed(1) + 'M' : (n / 1e9).toFixed(1) + 'B'
