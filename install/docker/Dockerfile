# Claude Defender — 路线 B2：轻量化 Docker 多账号隔离容器（Node 20 + Claude Code + Fail-Closed 门禁）
FROM node:20-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=en_US.UTF-8 \
    LC_ALL=en_US.UTF-8 \
    DISABLE_TELEMETRY=1 \
    DISABLE_ERROR_REPORTING=1 \
    DISABLE_BUG_COMMAND=1 \
    NO_PROXY=localhost,127.0.0.1,::1 \
    no_proxy=localhost,127.0.0.1,::1

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git tmux locales tzdata \
    && sed -i 's/# en_US.UTF-8 UTF-8/en_US.UTF-8 UTF-8/' /etc/locale.gen \
    && locale-gen \
    && npm install -g @anthropic-ai/claude-code \
    && rm -rf /var/lib/apt/lists/*

# 使用非 root 隔离用户运行 Claude Code
RUN useradd -m -s /bin/bash claude && mkdir -p /opt/claude-defender /workspace && chown -R claude:claude /opt/claude-defender /workspace

COPY scripts/claude-defender.mjs /opt/claude-defender/claude-defender.mjs
COPY install/docker/entrypoint.sh /usr/local/bin/defender-entrypoint.sh
RUN chmod +x /opt/claude-defender/claude-defender.mjs /usr/local/bin/defender-entrypoint.sh

USER claude
WORKDIR /workspace
ENTRYPOINT ["/usr/local/bin/defender-entrypoint.sh"]
CMD ["bash"]
