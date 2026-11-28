import { createServer } from 'node:http';
import { service } from './service.mjs';
const app = service();
const [command, ...args] = process.argv.slice(2);
if (command === 'account') {
  try {
    console.log(app.league.provision(args[0], args[1], Number(args[2]), args[3], Number(args[4] || 0)));
  } finally {
    app.close();
  }
} else if (command === 'settle') {
  try {
    app.league.tx(() => app.league.settle(Number(args[0]), args[1], args.slice(2)));
  } finally {
    app.close();
  }
} else if (!command) {
  createServer(app.handler).listen(Number(process.env.PORT || 8787), '127.0.0.1');
} else {
  app.close();
  throw Error('Unknown command');
}
