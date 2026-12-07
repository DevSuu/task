import { EventEmitter } from 'events';

// In Next.js (especially in development), global variables are necessary to prevent 
// multiple instances of EventEmitter from being created on hot reloads.
declare global {
  var sseEmitter: EventEmitter | undefined;
}

const emitter = global.sseEmitter || new EventEmitter();

// Increase max listeners if needed
emitter.setMaxListeners(200);

global.sseEmitter = emitter;

export default emitter;
