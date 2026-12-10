"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Input, Button, Form } from "@/components/ui";
import { getStaticAssetUrl } from "@/lib/storage/static-assets";

const BUTTON_IMAGES = [
  getStaticAssetUrl("/Buttons/Button 1.png"),
  getStaticAssetUrl("/Buttons/Button 2.png"),
  getStaticAssetUrl("/Buttons/Button 3.png"),
  getStaticAssetUrl("/Buttons/Button 4.png"),
];

const ERROR_MESSAGES: Record<string, string> = {
  email_exists: "E-mail já cadastrado.",
  invalid_data: "Dados inválidos. Verifique as informações fornecidas.",
  server_error: "Erro interno do servidor. Tente novamente mais tarde.",
  account_linking_required: "Já existe uma conta com este e-mail. Faça login para vincular.",
  discord_email_unverified: "E-mail do Discord não verificado.",
  oauth_state_invalid: "Sessão OAuth inválida ou expirada. Tente novamente.",
  oauth_access_denied: "Acesso cancelado no Discord.",
};

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const urlErrorMessage = urlError
    ? ERROR_MESSAGES[urlError] || "Erro ao criar conta. Tente novamente."
    : undefined;

  const [formData, setFormData] = useState({
    displayName: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: "player" as "player" | "master",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [buttonImage, setButtonImage] = useState<string>(BUTTON_IMAGES[0]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const randomIndex = Math.floor(Math.random() * BUTTON_IMAGES.length);
      setButtonImage(BUTTON_IMAGES[randomIndex]);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    // Limpar erro do campo ao digitar
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setIsLoading(true);

    // Validação local
    if (formData.password !== formData.confirmPassword) {
      setErrors({ confirmPassword: "As senhas não coincidem" });
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/register", {
        credentials: "include",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: formData.displayName,
          email: formData.email,
          password: formData.password,
          role: formData.role,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data.errors) {
          // Erros de validação do Zod
          const fieldErrors: Record<string, string> = {};
          data.errors.forEach((err: { path: string[]; message: string }) => {
            fieldErrors[err.path[0]] = err.message;
          });
          setErrors(fieldErrors);
        } else {
          setErrors({ general: data.error || "Erro ao criar conta" });
        }
        return;
      }

      const targetUrl = data.data?.redirect || "/";
      window.location.href = targetUrl;
    } catch {
      setErrors({ general: "Erro de conexão. Tente novamente." });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-dominant-deep text-secondary-pure px-4 py-8">
      <div className="max-w-md w-full space-y-8 bg-secondary-card p-8 rounded-xl border border-dominant-border shadow-xl">
        <div>
          <h1 className="text-3xl font-bold text-center text-secondary-pure">Criar Conta</h1>
          <p className="mt-2 text-center text-sm text-secondary-muted">
            Crie sua conta no Libmork para começar a jogar
          </p>
        </div>

        <Form
          method="post"
          action="/api/auth/register"
          onSubmit={handleSubmit}
          error={errors.general || urlErrorMessage}
        >
          <input type="hidden" name="role" value={formData.role} />
          <Input
            label="Nome"
            name="displayName"
            type="text"
            value={formData.displayName}
            onChange={handleChange}
            error={errors.displayName}
            required
            autoComplete="name"
            disabled={isLoading}
          />

          <Input
            label="E-mail"
            name="email"
            type="email"
            value={formData.email}
            onChange={handleChange}
            error={errors.email}
            required
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={isLoading}
          />

          <Input
            label="Senha"
            name="password"
            type="password"
            value={formData.password}
            onChange={handleChange}
            error={errors.password}
            required
            autoComplete="new-password"
            disabled={isLoading}
          />

          <Input
            label="Confirmar Senha"
            name="confirmPassword"
            type="password"
            value={formData.confirmPassword}
            onChange={handleChange}
            error={errors.confirmPassword}
            required
            autoComplete="new-password"
            disabled={isLoading}
          />

          <div>
            <label className="block text-sm font-medium text-secondary-muted mb-1">
              Tipo de conta
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, role: "player" }))}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  formData.role === "player"
                    ? "border-accent bg-accent text-secondary-pure"
                    : "border-secondary-border bg-dominant-dark text-secondary-muted hover:border-accent-vibrant hover:text-secondary-pure"
                }`}
              >
                Jogador
              </button>
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, role: "master" }))}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  formData.role === "master"
                    ? "border-accent bg-accent text-secondary-pure shadow-[0_0_10px_rgba(147,51,234,0.3)]"
                    : "border-secondary-border bg-dominant-dark text-secondary-muted hover:border-accent-vibrant hover:text-secondary-pure"
                }`}
              >
                Mestre
              </button>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full h-20 min-h-[70px]"
            bgImage={buttonImage}
            isLoading={isLoading}
          >
            Criar Conta
          </Button>
        </Form>

        <a
          href={`/api/auth/discord?redirect=${encodeURIComponent("/")}`}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-[#5865F2] bg-[#5865F2] font-medium text-white transition-opacity hover:opacity-90"
        >
          Continuar com Discord
        </a>

        <p className="text-center text-sm text-secondary-muted">
          Já tem uma conta?{" "}
          <Link
            href="/login"
            className="font-medium text-accent hover:text-accent-hover transition-colors"
          >
            Fazer login
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}
