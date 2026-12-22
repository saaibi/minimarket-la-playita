export type AppleWebSdk = {
  auth: {
    init(options: {
      clientId: string;
      scope: string;
      redirectURI: string;
      state: string;
      nonce: string;
      usePopup: boolean;
    }): void;
    signIn(): Promise<{
      authorization: { id_token: string; code: string; state: string };
    }>;
  };
};
let loading: Promise<AppleWebSdk> | undefined;
export function loadAppleSdk(): Promise<AppleWebSdk> {
  if (loading) return loading;
  loading = new Promise<AppleWebSdk>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      script.remove();
      reject(Error("APPLE_UNAVAILABLE"));
    }, 10000);
    script.src =
      "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      const sdk = (window as unknown as { AppleID?: AppleWebSdk }).AppleID;
      sdk ? resolve(sdk) : reject(Error("APPLE_UNAVAILABLE"));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(Error("APPLE_UNAVAILABLE"));
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
