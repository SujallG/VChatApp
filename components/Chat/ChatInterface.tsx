'use client';

import { useState, useEffect, useRef } from "react";
import { encryptMessage, decryptMessage } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabaseClient";

interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
}

interface Profile {
  id: string;
  username?: string;
  public_key?: string;
}

export const ChatInterface = () => {
  const [user, setUser] = useState<{ id: string; username: string } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [profiles, setProfiles] = useState<(Profile & { lastMessage?: string })[]>([]);
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch logged-in user from Supabase auth session
  useEffect(() => {
    const fetchUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", session.user.id)
          .single();
        setUser({ id: session.user.id, username: profile?.username || "Chats" });
      }
    };

    fetchUser();

    // Subscribe to auth state changes
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser({ id: session.user.id, username: session.user.email || "Chats" });
      } else setUser(null);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const userId = user?.id || "";

  // Run once userId is ready
  useEffect(() => {
    if (userId) fetchProfiles();
  }, [userId]);

  useEffect(() => {
    if (selectedUser) {
      fetchMessages();
      subscribeToMessages();
    }
  }, [selectedUser]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchProfiles = async () => {
    if (!userId) return;
    const { data: profilesData } = await supabase
      .from("profiles")
      .select("*")
      .neq("id", userId);

    if (!profilesData) return;

    const enrichedProfiles = await Promise.all(
      profilesData.map(async (profile) => {
        const { data: lastMsg } = await supabase
          .from("messages")
          .select("*")
          .or(
            `and(sender_id.eq.${userId},recipient_id.eq.${profile.id}),and(sender_id.eq.${profile.id},recipient_id.eq.${userId})`
          )
          .order("created_at", { ascending: false })
          .limit(1)
          .single();

        if (!lastMsg) return { ...profile, lastMessage: "" };

        // try decrypt
        const secretKey = localStorage.getItem("secretKey");
        let preview = "";
        if (secretKey) {
          try {
            const parsed = JSON.parse(lastMsg.content);
            if (parsed?.nonce && parsed?.message) {
              preview = decryptMessage(
                parsed,
                profile.public_key || "",
                secretKey
              );
            } else preview = lastMsg.content;
          } catch {
            preview = lastMsg.content;
          }
        }

        return { ...profile, lastMessage: preview };
      })
    );

    setProfiles(enrichedProfiles);
  };

  const fetchMessages = async () => {
    if (!selectedUser || !userId) return;

    const { data } = await supabase
      .from("messages")
      .select("*")
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${selectedUser.id}),and(sender_id.eq.${selectedUser.id},recipient_id.eq.${userId})`
      )
      .order("created_at", { ascending: true });

    if (data) {
      const decryptedMsgs = await decryptAllMessages(data);
      setMessages(decryptedMsgs);
    }
  };

  const decryptAllMessages = async (msgs: Message[]) => {
    const secretKey = localStorage.getItem("secretKey");
    if (!secretKey) return msgs;

    return Promise.all(
      msgs.map(async (msg) => {
        try {
          let parsed: any;
          try {
            parsed = JSON.parse(msg.content);
          } catch {
            return msg;
          }

          if (!parsed?.nonce || !parsed?.message) return msg;

          const otherPartyPublicKey = selectedUser?.public_key;

          if (!otherPartyPublicKey)
            return { ...msg, content: "❌ Missing public key for decryption" };

          const decrypted = decryptMessage(parsed, otherPartyPublicKey, secretKey);
          return { ...msg, content: decrypted };
        } catch {
          return { ...msg, content: "⚠️ Unable to decrypt message" };
        }
      })
    );
  };

  const subscribeToMessages = () => {
    if (!selectedUser) return;

    const channel = supabase
      .channel("schema-db-changes")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `sender_id=eq.${selectedUser.id}`,
        },
        async (payload) => {
          const newMsg = payload.new as Message;

          if (newMsg.recipient_id === userId) {
            const decrypted = await decryptAllMessages([newMsg]);
            setMessages((prev) => [...prev, decrypted[0]]);
            fetchProfiles();
          }
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedUser || !userId) return;

    const secretKey = localStorage.getItem("secretKey");
    if (!secretKey) {
      alert("No secret key found — please log in again.");
      return;
    }

    const { data: recipient } = await supabase
      .from("profiles")
      .select("public_key")
      .eq("id", selectedUser.id)
      .single();

    if (!recipient?.public_key) {
      alert("Recipient has no public key.");
      return;
    }

    const encrypted = encryptMessage(newMessage.trim(), recipient.public_key, secretKey);

    const { data, error } = await supabase
      .from("messages")
      .insert({
        sender_id: userId,
        recipient_id: selectedUser.id,
        content: JSON.stringify(encrypted),
      })
      .select()
      .single();

    if (error) return alert("Error sending message: " + error.message);

    if (data) {
      setMessages((prev) => [...prev, { ...data, content: newMessage.trim() }]);
      setNewMessage("");
      fetchProfiles();
    }
  };

  const scrollToBottom = () =>
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });

  const filteredProfiles = profiles.filter((profile) =>
    profile.username?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!user) return null; // replace isSignedIn check

  return (
    <div className="chat-container">
      {/* Sidebar */}
      <aside className="chat-sidebar">
        {/* Header */}
        <div className="chat-sidebar-header">
          <div className="chat-sidebar-header-top">
            <h2 className="chat-title">{user?.username || "Chats"}</h2>
            <Button
              className="chat-signout-btn"
              onClick={async () => {
                await supabase.auth.signOut();
                setUser(null);
              }}
            >
              Sign Out
            </Button>
          </div>

          {/* Search */}
          <div className="chat-search-wrapper">
            <input
              placeholder="Search users..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="chat-search-input"
            />
            <span className="chat-search-icon">🔍</span>
          </div>
        </div>

        {/* User List */}
        <div className="chat-user-list">
          {filteredProfiles.map((profile, index) => (
            <button
              key={profile.id}
              onClick={() => setSelectedUser(profile)}
              className={`chat-user-btn ${selectedUser?.id === profile.id ? "selected" : ""}`}
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <div className="chat-user-info">
                <div className="chat-user-avatar">
                  {profile.username?.substring(0, 2).toUpperCase()}
                </div>
                <div className="chat-user-text">
                  <span className="chat-user-name">{profile.username}</span>
                  <span className="chat-user-last">{profile.lastMessage || "No messages yet"}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="chat-main">
        {selectedUser ? (
          <>
            {/* Header */}
            <header className="chat-main-header">
              <div className="chat-main-header-user">
                <div className="chat-main-avatar">
                  {selectedUser.username?.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="chat-main-username">{selectedUser.username}</h3>
                  <p className="chat-main-status">
                    <span className="chat-online-dot" /> Online
                  </p>
                </div>
              </div>
            </header>

            {/* Messages */}
            <section className="chat-messages">
              <div className="chat-messages-inner">
                {messages.map((message, index) => (
                  <div
                    key={message.id}
                    className={`chat-message-wrapper ${message.sender_id === userId ? "sent" : "received"}`}
                    style={{ animation: `fadeIn 0.5s ease ${index * 0.1}s forwards` }}
                  >
                    <div className={`chat-message ${message.sender_id === userId ? "sent-msg" : "received-msg"}`}>
                      <div className="chat-message-content">{message.content}</div>
                      <small className={`chat-message-time ${message.sender_id === userId ? "right" : "left"}`}>
                        {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </small>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </section>

            {/* Input */}
            <form onSubmit={sendMessage} className="chat-input-form">
              <input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Type your message..."
                className="chat-input"
              />
              <Button type="submit" disabled={!newMessage.trim()} className="chat-send-btn">
                Send
              </Button>
            </form>
          </>
        ) : (
          <div className="chat-welcome">
            <div className="chat-welcome-icon">💬</div>
            <h3 className="chat-welcome-title">Welcome to Chat</h3>
            <p className="chat-welcome-text">Select a user to start chatting</p>
          </div>
        )}
      </main>

      <style jsx>{`
        .chat-container {
          position: fixed;
          inset: 0;
          display: flex;
          overflow: hidden;
          font-family: sans-serif;
          background: linear-gradient(135deg, #000000 0%, #667eea 50%, #764ba2 100%);
        }

        /* Sidebar */
        .chat-sidebar {
          width: 320px;
          display: flex;
          flex-direction: column;
          background-color: rgba(0,0,0,0.3);
          backdrop-filter: blur(20px);
          border-right: 1px solid rgba(255,255,255,0.1);
          box-shadow: 0 8px 32px rgba(0,0,0,0.3);
        }

        .chat-sidebar-header {
          padding: 24px;
          background: linear-gradient(to bottom, rgba(0,0,0,0.4), rgba(0,0,0,0.3));
          border-bottom: 1px solid rgba(255,255,255,0.1);
        }

        .chat-sidebar-header-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
        }

        .chat-title {
          color: white;
          font-size: 20px;
          font-weight: 800;
          text-shadow: 0 2px 4px rgba(0,0,0,0.5);
        }

        .chat-signout-btn {
          background: linear-gradient(
            135deg,
            #ff6b6b 0%,
            #ee5a52 100%
          );
          border: none;
          border-radius: 12px;
          padding: 8px 16px;
          color: white;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.3s ease;
          box-shadow: 0 4px 15px rgba(255, 107, 107, 0.5);
        }
        .chat-signout-btn:hover {
          transform: translateY(-3px);
          box-shadow: 0 6px 20px rgba(255, 107, 107, 0.7);
        }

        .chat-search-wrapper {
          position: relative;
          display: flex;
          justify-content: center;
        }
        .chat-search-input {
          width: 90%;
          padding: 12px 16px 12px 40px;
          border-radius: 24px;
          border: 1px solid rgba(255,255,255,0.3);
          background-color: rgba(0,0,0,0.4);
          color: white;
          font-size: 14px;
          outline: none;
        }
        .chat-search-icon {
          position: absolute;
          left: 28px;
          top: 50%;
          transform: translateY(-50%);
          color: rgba(255,255,255,0.7);
          font-size: 18px;
        }

        .chat-user-list {
          flex: 1;
          overflow-y: auto;
          padding: 8px;
        }
        .chat-user-btn {
          width: 100%;
          padding: 16px;
          text-align: left;
          border-radius: 12px;
          margin-bottom: 4px;
          transition: all 0.3s;
          opacity: 0;
          animation: fadeIn 0.5s ease forwards;
        }
        .chat-user-btn.selected {
          background: linear-gradient(to bottom right, rgba(14,165,233,0.9), rgba(139,92,246,0.9));
          border: 1px solid rgba(255,255,255,0.3);
          backdrop-filter: blur(10px);
        }
        .chat-user-btn:hover {
          background: rgba(255,255,255,0.15);
          transform: translateX(4px);
        }
        .chat-user-info {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .chat-user-avatar {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: linear-gradient(to bottom right, #667eea, #764ba2);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: bold;
          font-size: 12px;
          color: white;
          box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        }
        .chat-user-text {
          display: flex;
          flex-direction: column;
        }
        .chat-user-name {
          font-size: 15px;
          font-weight: 600;
          color: white;
          text-shadow: 0 1px 2px rgba(0,0,0,0.5);
        }
        .chat-user-last {
          font-size: 13px;
          color: rgba(255,255,255,0.7);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          width: 200px;
        }

        /* Main */
        .chat-main {
          flex: 1;
          display: flex;
          flex-direction: column;
          background-color: rgba(0,0,0,0.2);
          backdrop-filter: blur(20px);
        }
        .chat-main-header {
          padding: 20px;
          background: linear-gradient(to bottom, rgba(0,0,0,0.3), rgba(0,0,0,0.2));
          border-bottom: 1px solid rgba(255,255,255,0.1);
          backdrop-filter: blur(10px);
        }
        .chat-main-header-user {
          display: flex;
          align-items: center;
          gap: 16px;
        }
        .chat-main-avatar {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: linear-gradient(to bottom right, #f9a8d4, #f472b6);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: bold;
          color: white;
          box-shadow: 0 4px 15px rgba(240,147,251,0.4);
        }
        .chat-main-username {
          color: white;
          font-size: 18px;
          font-weight: 800;
          text-shadow: 0 2px 4px rgba(0,0,0,0.5);
        }
        .chat-main-status {
          font-size: 14px;
          color: rgba(255,255,255,0.9);
          display: flex;
          align-items: center;
          gap: 8px;
          text-shadow: 0 1px 2px rgba(0,0,0,0.5);
        }
        .chat-online-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background-color: #10b981;
          display: inline-block;
        }

        /* Messages */
        .chat-messages {
          flex: 1;
          overflow-y: auto;
          padding: 16px;
        }
        .chat-messages-inner {
          max-width: 800px;
          margin: 0 auto;
        }
        .chat-message-wrapper {
          display: flex;
          margin-bottom: 12px;
          opacity: 0;
        }
        .chat-message-wrapper.sent {
          justify-content: flex-end;
        }
        .chat-message-wrapper.received {
          justify-content: flex-start;
        }
        .chat-message {
          padding: 12px 16px;
          border-radius: 24px;
          max-width: 70%;
          backdrop-filter: blur(10px);
          transition: all 0.3s;
          cursor: pointer;
        }
        .chat-message.sent-msg {
          background: linear-gradient(to bottom right, #667eea, #764ba2);
          box-shadow: 0 8px 25px rgba(102,126,234,0.4);
        }
        .chat-message.received-msg {
          background: rgba(0,0,0,0.4);
          border: 1px solid rgba(255,255,255,0.2);
          box-shadow: 0 4px 15px rgba(0,0,0,0.3);
        }
        .chat-message-content {
          font-size: 15px;
          line-height: 1.4;
          text-shadow: 0 1px 2px rgba(0,0,0,0.3);
        }
        .chat-message-time {
          display: block;
          margin-top: 4px;
          font-size: 11px;
          color: rgba(255,255,255,0.8);
          text-shadow: 0 1px 1px rgba(0,0,0,0.3);
        }
        .chat-message-time.right {
          text-align: right;
        }
        .chat-message-time.left {
          text-align: left;
        }

        /* Input */
        .chat-input-form {
          display: flex;
          gap: 12px;
          padding: 16px;
          background-color: rgba(0,0,0,0.3);
          border-top: 1px solid rgba(255,255,255,0.1);
          backdrop-filter: blur(10px);
        }
        .chat-input {
          flex: 1;
          padding: 12px 20px;
          border-radius: 20px;
          border: 1px solid rgba(255,255,255,0.3);
          background-color: rgba(0,0,0,0.4);
          color: white;
          font-size: 14px;
          outline: none;
        }
        .chat-send-btn {
          padding: 12px 24px;
          border-radius: 20px;
          font-weight: 600;
          font-size: 14px;
          transition: all 0.2s;
        }
        .chat-send-btn:disabled {
          background-color: rgba(0,0,0,0.4);
          opacity: 0.6;
          cursor: not-allowed;
        }

        /* Welcome */
        .chat-welcome {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          text-align: center;
          color: rgba(255,255,255,0.9);
          padding: 40px;
          background-color: rgba(0,0,0,0.2);
        }
        .chat-welcome-icon {
          font-size: 64px;
          margin-bottom: 16px;
          filter: drop-shadow(0 4px 8px rgba(0,0,0,0.3));
        }
        .chat-welcome-title {
          font-size: 24px;
          font-weight: 800;
          margin-bottom: 8px;
          text-shadow: 0 2px 4px rgba(0,0,0,0.5);
        }
        .chat-welcome-text {
          font-size: 14px;
          text-shadow: 0 1px 2px rgba(0,0,0,0.3);
        }

        /* Animations */
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
};
