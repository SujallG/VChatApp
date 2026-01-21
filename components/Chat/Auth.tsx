'use client';

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { generateKeys } from "@/lib/crypto";

export const Auth = () => {
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username: username || email.split("@")[0] } },
        });

        if (error) throw error;
        if (!data?.user?.id) throw new Error("Signup succeeded but no user ID returned.");

        const { publicKey, secretKey } = generateKeys();

        const { error: updateError } = await supabase
          .from("profiles")
          .upsert([
            {
              id: data.user.id,
              username: username || email.split("@")[0],
              public_key: publicKey,
            },
          ]);

        if (updateError) {
          console.warn("⚠️ Failed to save public key:", updateError.message);
        }

        localStorage.setItem("secretKey", secretKey);
        localStorage.setItem("privateKey", secretKey);
        alert("✅ Account created! You can now sign in.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;

        const { data: profile } = await supabase
          .from("profiles")
          .select("public_key")
          .eq("id", data.user.id)
          .single();

        if (!profile?.public_key) {
          const { publicKey, secretKey } = generateKeys();
          await supabase
            .from("profiles")
            .update({ public_key: publicKey })
            .eq("id", data.user.id);
          localStorage.setItem("secretKey", secretKey);
          localStorage.setItem("privateKey", secretKey);
        }

        alert("👋 Welcome back!");
      }
    } catch (err: any) {
      console.error(err);
      alert("❌ " + (err?.message || String(err)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="blob blob-purple" />
      <div className="blob blob-blue" />

      <div className="auth-card-wrapper">
        <div className="auth-card">
          <div className="auth-card-header">
            <h2 className="auth-card-title">
              🔐 {isSignUp ? "Create Your Secure Account" : "Welcome Back"}
            </h2>
          </div>

          <div className="auth-card-content">
            <form onSubmit={handleAuth} className="auth-form">
              {isSignUp && (
                <div className="form-group">
                  <label>Username</label>
                  <input
                    type="text"
                    placeholder="johndoe"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="form-input"
                  />
                </div>
              )}

              <div className="form-group">
                <label>Email</label>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <label>Password</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="form-input"
                />
              </div>

              <button type="submit" disabled={loading} className="auth-button">
                {loading
                  ? "⏳ Please wait..."
                  : isSignUp
                  ? "Create Account"
                  : "Sign In"}
              </button>
            </form>

            <div className="toggle-auth">
              <button onClick={() => setIsSignUp(!isSignUp)} className="toggle-button">
                {isSignUp
                  ? "Already have an account? Sign in"
                  : "Don't have an account? Sign up"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        .auth-container {
          position: relative;
          width: 100%;
          height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(135deg, #000, #1e1b4d, #6b21a8);
          overflow: hidden;
          font-family: sans-serif;
        }

        .blob {
          position: absolute;
          border-radius: 50%;
          filter: blur(160px);
        }

        .blob-purple {
          width: 600px;
          height: 600px;
          top: -10%;
          left: -10%;
          background: rgba(147, 51, 234, 0.3);
        }

        .blob-blue {
          width: 500px;
          height: 500px;
          bottom: -10%;
          right: -10%;
          background: rgba(59, 130, 246, 0.3);
        }

        .auth-card-wrapper {
          z-index: 10;
          width: 100%;
          max-width: 400px;
          transition: all 0.3s ease;
        }

        .auth-card {
          background: rgba(255, 255, 255, 0.1);
          backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 24px;
          box-shadow: 0 0 40px rgba(0, 0, 0, 0.5);
          color: white;
          padding: 24px;
        }

        .auth-card:hover {
          box-shadow: 0 0 60px rgba(147, 51, 234, 0.4);
        }

        .auth-card-header {
          text-align: center;
          margin-bottom: 16px;
        }

        .auth-card-title {
          font-size: 1.5rem;
          font-weight: 600;
          text-shadow: 0 2px 4px rgba(0,0,0,0.5);
        }

        .auth-card-content {
          margin-top: 8px;
        }

        .auth-form {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .form-group {
          display: flex;
          flex-direction: column;
        }

        .form-group label {
          font-size: 0.875rem;
          color: #d1d5db;
          margin-bottom: 4px;
        }

        .form-input {
          padding: 8px 12px;
          border: 1px solid rgba(255,255,255,0.2);
          border-radius: 12px;
          background: rgba(0,0,0,0.3);
          color: white;
          outline: none;
        }

        .form-input::placeholder {
          color: #9ca3af;
        }

        .form-input:focus {
          border-color: #8b5cf6;
          box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.4);
        }

        .auth-button {
          padding: 12px;
          border: none;
          border-radius: 12px;
          font-size: 1rem;
          font-weight: 500;
          background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);
          color: white;
          cursor: pointer;
          transition: all 0.3s ease;
        }

        .auth-button:hover {
          transform: scale(1.02);
          box-shadow: 0 0 25px rgba(147,51,234,0.5);
        }

        .auth-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .toggle-auth {
          margin-top: 24px;
          text-align: center;
        }

        .toggle-button {
          background: none;
          border: none;
          color: #d1d5db;
          font-size: 0.875rem;
          cursor: pointer;
          transition: color 0.2s ease;
        }

        .toggle-button:hover {
          color: white;
        }
      `}</style>
    </div>
  );
};
