export default {
  commands: {
    ping: { name: "ping", description: "Shows Fernn’s latency." },
  },
  messages: {
    "ping.waiting": "Waiting for the first measurement.",
    "ping.result": "{ms} ms",
  },
} as const;
