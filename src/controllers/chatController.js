// chatController.js - datos del chat para la API (quien esta conectado)
class ChatController {
  constructor(hub) {
    this.hub = hub;
  }

  estado = async () => ({ usuarios: this.hub.usuarios() });
}

module.exports = ChatController;
