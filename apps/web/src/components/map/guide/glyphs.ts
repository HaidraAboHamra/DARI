/** 24×24 line glyphs by icon name (`map_layers.icon`). An unknown name falls back to a dot. */
const GLYPHS: Record<string, string> = {
  health: 'M12 5v14M5 12h14',
  landmark: 'M4 20h16M6 20v-9M10 20v-9M14 20v-9M18 20v-9M4 11h16L12 4z',
  shopping: 'M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0',
  events: 'M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  property: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  news: 'M5 5h11v14H6a1 1 0 0 1-1-1zM16 9h3v9a1 1 0 0 1-2 0M8 9h5M8 12h5M8 15h3',
  food: 'M8 3v7M6 3v4a2 2 0 0 0 4 0V3M8 10v11M17 21V3c-2 1.5-3 4-3 7v3h3',
  hospital: 'M5 20V6h14v14zM12 9v6M9 12h6',
  office: 'M6 20V4h12v16zM9 8h2M13 8h2M9 12h2M13 12h2M10 20v-4h4v4',
  school: 'M3 9l9-4 9 4-9 4zM7 11v5c2 2 8 2 10 0v-5M21 9v5',
  bank: 'M4 9h16l-8-5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16M4 17h16',
  fuel: 'M5 20V5h8v15zM5 11h8M13 9h3v7a1.5 1.5 0 0 0 3 0V8l-2-2',
  mosque: 'M5 20v-7h14v7zM6 13c0-4 6-5 6-8 0 3 6 4 6 8M12 5V3M11 20v-3h2v3',
  park: 'M12 21v-6M12 15l-6-1 3-4-2-1 5-6 5 6-2 1 3 4z',
};
const DOT = 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';

export const glyphPath = (icon: string): string => GLYPHS[icon] ?? DOT;
