# AgentDeck im Container: Node.js von AgentDeck und der ssh-agent auch in Login-Shells der Sitzungen
case ":$PATH:" in *:/opt/agentdeck/node/bin:*) ;; *) PATH="$PATH:/opt/agentdeck/node/bin" ;; esac
export PATH
if [ -z "${SSH_AUTH_SOCK:-}" ] && [ -S "/run/user/$(id -u)/openssh_agent" ]; then
  export SSH_AUTH_SOCK="/run/user/$(id -u)/openssh_agent"
fi
