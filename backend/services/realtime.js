'use strict';
// Socket.IO hub: users join room user:<id>, admins join room admins.
let io = null;
module.exports = {
  init(server) {
    const { Server } = require('socket.io');
    io = new Server(server, { cors: { origin: false } });
    return io;
  },
  get io() { return io; },
  toUser(userId, event, data) { if (io) io.to(`user:${userId}`).emit(event, data); },
  toAdmins(event, data) { if (io) io.to('admins').emit(event, data); },
};
