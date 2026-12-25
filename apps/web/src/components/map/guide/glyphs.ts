/** 24×24 line glyphs by icon name (`map_layers.icon`). An unknown name falls back to a dot. */
const GLYPHS: Record<string, string> = {
  health: 'M12 5v14M5 12h14',
  landmark: 'M4 20h16M6 20v-9M10 20v-9M14 20v-9M18 20v-9M4 11h16L12 4z',
  shopping: 'M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0',
  events: 'M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  property: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  news: 'M5 5h11v14H6a1 1 0 0 1-1-1zM16 9h3v9a1 1 0 0 1-2 0M8 9h5M8 12h5M8 15h3',
  food: 'M8 3v7M6 3v4a2 2 0 0 0 4 0V3M8 10v11M17 21V3c-2 1.5-3 4-3 7v3h3',
  park: 'M12 21v-6M12 15l-6-1 3-4-2-1 5-6 5 6-2 1 3 4z',
};
const DOT = 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';

export const glyphPath = (icon: string): string => GLYPHS[icon] ?? DOT;
