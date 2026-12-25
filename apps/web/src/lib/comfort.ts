/** What a visitor chose for their eyes. Kept on their device only. */
export type Theme = 'auto' | 'light' | 'dark';
export type TextSize = 'normal' | 'large' | 'xlarge';
export interface Comfort {
  theme: Theme;
  text: TextSize;
}

export const COMFORT_KEY = 'dari-comfort';
export const DEFAULT_COMFORT: Comfort = { theme: 'auto', text: 'normal' };

/** Reads whatever is stored; anything unknown falls back to the default. */
export function parseComfort(stored: string | null): Comfort {
  try {
    const v = JSON.parse(stored ?? '{}') as Partial<Comfort> | null;
    return {
      theme: v?.theme === 'light' || v?.theme === 'dark' ? v.theme : 'auto',
      text: v?.text === 'large' || v?.text === 'xlarge' ? v.text : 'normal',
    };
  } catch {
    return DEFAULT_COMFORT;
  }
}

/**
 * Runs in <head> before the first paint, so a dark page never flashes white. «تلقائي» follows the
 * phone, and keeps following it while the page is open. /embed is drawn inside the app: left alone.
 */
export const COMFORT_SCRIPT = `(function(){
if(location.pathname.indexOf('/embed')===0)return;
var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: dark)');
var now;function apply(e){var s={};if(e&&e.type==='dari-comfort')now=e.detail;try{s=JSON.parse(localStorage.getItem('${COMFORT_KEY}')||'{}')||{}}catch(x){s=now||s}
d.dataset.theme=s.theme==='dark'||(s.theme!=='light'&&m.matches)?'dark':'light';
d.dataset.text=s.text==='large'||s.text==='xlarge'?s.text:'normal'}
apply();if(m.addEventListener)m.addEventListener('change',apply);
window.addEventListener('storage',apply);window.addEventListener('dari-comfort',apply)})()`;
