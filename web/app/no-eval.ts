// Has to come before anything that checks a shape. zod would try out eval the first time, which the server's content policy blocks and the browser reports.
import { config } from 'zod';

config({ jitless: true });
