import { Github } from "lucide-react";
import { FcGoogle } from "react-icons/fc";

interface OAuthButtonsProps {
  onGoogle: () => void;
  onGithub: () => void;
  pending: boolean;
}

export function OAuthButtons({ onGoogle, onGithub, pending }: OAuthButtonsProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <button
        type="button"
        data-test="google-oauth-button"
        disabled={pending}
        onClick={onGoogle}
        className="btn btn-outline w-full gap-2 shadow-sm transition-shadow hover:shadow-md"
      >
        <FcGoogle className="size-5" aria-hidden />
        <span className="font-semibold">Continue with Google</span>
      </button>
      <button
        type="button"
        data-test="github-oauth-button"
        disabled={pending}
        onClick={onGithub}
        className="btn btn-outline w-full gap-2 shadow-sm transition-shadow hover:shadow-md"
      >
        <Github className="size-5" aria-hidden />
        <span className="font-semibold">Continue with GitHub</span>
      </button>
    </div>
  );
}
