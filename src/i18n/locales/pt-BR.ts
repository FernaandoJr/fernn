export default {
  commands: {
    ping: { name: "ping", description: "Mostra a latência do Fernn." },
  },
  messages: {
    "ping.waiting": "Aguardando medição.",
    "ping.result": "{ms} ms",
  },
} as const;
