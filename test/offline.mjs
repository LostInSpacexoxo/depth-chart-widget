// Enforce the boundary at the socket, including connections opened by fetch.
import { Socket } from 'node:net';
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === 'object' ? first.host : args[1];
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error('Offline test blocked an outbound connection');
  return connect.apply(this, args);
};
