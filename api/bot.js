// The officer app's side of the Telegram bot: link a chat, and fetch the drones it made.
import { bot } from '../Module/Police app software/server/hosted.js';

const answer = (request) => bot().app(request);
export const GET = answer, POST = answer;
