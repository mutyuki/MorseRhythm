/** パッケージ名。診断表示とログの識別子に使う。 */
export const DOMAIN_PACKAGE_NAME = "@morse/domain";

/** ドメイン層の版。設定スナップショットの版照合に使う。 */
export const DOMAIN_VERSION = "0.0.0";

/** 公開する版情報。呼び出し側で書き換えられないよう凍結する。 */
export const domainVersion = Object.freeze({
  name: DOMAIN_PACKAGE_NAME,
  version: DOMAIN_VERSION,
});

const unusedForCiCheck = 1;
