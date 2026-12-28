export default {
  commands: {
    ping: { name: "ping", description: "Muestra la latencia de Fernn." },
  },
  messages: {
    "ping.waiting": "Esperando la primera medición.",
    "ping.result": "{ms} ms",
  },
} as const;
