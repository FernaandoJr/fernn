// Gerado por bun run i18n:generate.
import "i18next";
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    strictKeyChecks: true;
    strictInterpolationChecks: true;
    keySeparator: false;
    resources: {
      common: {
        pingCommand: string;
        showLatency: string;
        waitingForLatency: string;
        latencyInMilliseconds: "{{ms, number}}";
        invalidSetting: "{{setting}}";
        invalidDiscordResponse: string;
        applicationMismatch: string;
        invalidServerList: string;
        invalidServerPage: string;
        testServerUnavailable: string;
        invalidCommandList: string;
        unexpectedCommand: string;
        unknownOperation: string;
        invalidConfirmation: string;
        commandVerificationFailed: string;
        duplicateCommand: string;
        duplicateLocalizedCommand: "{{locale}} {{name}}";
        invalidCooldown: string;
        invalidComponentRoute: "{{id}}";
        invalidCommandRoute: "{{name}}";
        interactionUnavailable: string;
        interactionDenied: string;
        interactionFailed: string;
        cooldownActive: "{{seconds, number}}";
        developerOnly: string;
        guildOnly: string;
        guildRestricted: string;
        channelRestricted: string;
        roleRequired: string;
        missingMemberPermissions: string;
        missingBotPermissions: string;
        targetUnavailable: string;
        cannotModerateSelf: string;
        cannotModerateFernn: string;
        cannotModerateOwner: string;
        memberHierarchy: string;
        botHierarchy: string;
        cannotTimeoutAdmin: string;
      };
    };
  }
}
