// Telegram calls this. The bot checks Telegram's secret header first.
import { bot } from '../Module/Police app software/server/hosted.js';

export const POST = (request) => bot().webhook(request);
