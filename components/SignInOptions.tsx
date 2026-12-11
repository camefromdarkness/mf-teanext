"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";

type SignInOptionsProps = {
  redirectTo: string;
  vkReady: boolean;
};

export default function SignInOptions({
  redirectTo,
  vkReady,
}: SignInOptionsProps) {
  const [error, setError] = useState("");

  async function handleSignIn() {
    setError("");
    try {
      await signIn("vkid", { redirectTo });
    } catch (signInError) {
      console.error("Не удалось начать вход.", signInError);
      setError("Не удалось начать вход. Попробуйте ещё раз.");
    }
  }

  return (
    <div className="signin-options">
      <button
        type="button"
        className="signin-provider signin-vk"
        disabled={!vkReady}
        onClick={() => void handleSignIn()}
      >
        <span className="signin-provider-icon" aria-hidden="true">
          VK
        </span>
        <span>Войти через VK ID</span>
      </button>
      {!vkReady && (
        <p className="signin-setup-note">
          Вход станет доступен после настройки приложения VK ID на сервере.
        </p>
      )}
      {error && (
        <p className="signin-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
