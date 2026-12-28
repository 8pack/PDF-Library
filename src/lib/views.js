// The seven view sizes from the design. min is the narrowest a card may get.
export const VIEWS = [
  { key: 'details', label: 'Details', d: 'M3 6h4M10 6h11M3 12h4M10 12h11M3 18h4M10 18h11' },
  { key: 'list', label: 'List', row: true, thumb: [22, 28], d: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  { key: 'small', label: 'Small', min: 230, row: true, thumb: [45, 60], d: 'M4 5h3v3H4zM11 5h3v3h-3zM18 5h3v3h-3zM4 11h3v3H4zM11 11h3v3h-3zM18 11h3v3h-3zM4 17h3v3H4zM11 17h3v3h-3zM18 17h3v3h-3z' },
  { key: 'tiles', label: 'Tiles', min: 310, row: true, chips: true, thumb: [87, 116], d: 'M3 4h7v7H3zM13 6h8M13 9h5M3 14h7v7H3zM13 16h8M13 19h5' },
  { key: 'medium', label: 'Medium', min: 130, chips: true, d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { key: 'large', label: 'Large', min: 180, chips: true, d: 'M3 5h8v14H3zM13 5h8v14h-8z' },
  { key: 'xl', label: 'Extra large', short: 'XL', min: 260, chips: true, d: 'M4 3h16v18H4zM7 17l4-5 3 3 1-1 2 3z' },
];
