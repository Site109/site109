import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rawHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const bodyMatch = rawHtml.match(/<body>([\s\S]*?)<\/body>/i);
const bodyHtml = bodyMatch ? bodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, '') : '';

export function mountHtmlFixture(): void {
  const happyDOM = (window as unknown as { happyDOM?: { setURL?: (u: string) => void } }).happyDOM;
  if (happyDOM?.setURL && location.protocol !== 'https:') {
    happyDOM.setURL('https://site109.click/');
  }
  document.documentElement.innerHTML = `<head><base href="https://site109.click/"><title>Site-109 Lockdown</title></head><body>${bodyHtml}</body>`;
  document.body.className = '';
}
