// Runs on the server before every request, page or file. Signed-out visitors get the sign-in page and nothing else.
import { next } from '@vercel/functions';
import { hosted } from './Module/Police app software/server/hosted.js';

export default async function gate(request) {
  try { return await hosted().gate(request) ?? next(); } catch (e) { console.error(e); return new Response('Sign-in is not working right now.', { status: 503 }); } // any fault keeps the site shut
}
