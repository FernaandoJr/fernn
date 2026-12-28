// Contratos verificados por tsc, sem executar as chamadas no bot.
import { i18n } from "../src/i18n/index.ts";

i18n.t("latencyInMilliseconds", { ms: 42 });
// @ts-expect-error A chave precisa existir em common.json.
i18n.t("unknownKey");
// @ts-expect-error A mensagem de latência exige o parâmetro ms.
i18n.t("latencyInMilliseconds");
// @ts-expect-error O formato number exige um valor numérico.
i18n.t("latencyInMilliseconds", { ms: "42" });
// @ts-expect-error Faltou o nome do comando.
i18n.t("duplicateLocalizedCommand", { locale: "pt-BR" });
