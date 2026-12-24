# The studio in one image: web app, local API, headless Blender and ffmpeg. No GPU needed.

FROM node:24-slim AS studio
WORKDIR /studio
COPY studio* ./
RUN mkdir -p dist && if [ -f package.json ]; then npm ci && npm run build; fi


FROM python:3.13-slim-trixie

# The X and GL libraries are only there because Blender links to them; rendering is Cycles on the CPU.
# git is what the chat agent's CLI expects to find.
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl xz-utils git ffmpeg fonts-dejavu-core \
        libegl1 libgl1 libgomp1 libsm6 libice6 libx11-6 libxext6 libxfixes3 libxi6 libxkbcommon0 libxrender1 libxxf86vm1 \
    && rm -rf /var/lib/apt/lists/*

ARG BLENDER_VERSION=5.3.1
RUN mkdir /opt/blender \
    && curl -fsSL https://download.blender.org/release/Blender${BLENDER_VERSION%.*}/blender-${BLENDER_VERSION}-linux-x64.tar.xz -o /tmp/b.tar.xz \
    && tar -xJf /tmp/b.tar.xz -C /opt/blender --strip-components 1 && rm /tmp/b.tar.xz \
    && ln -s /opt/blender/blender /usr/local/bin/blender

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
COPY --from=studio /studio/dist studio/dist

# EEVEE also works here, through Mesa's software OpenGL (libgl1-mesa-dri), but takes about five times as long as Cycles.
# COMFY_URL: inside a container, localhost is the container itself; this name is the machine it runs on.
ENV RENDER_ENGINE=CYCLES PYTHONUNBUFFERED=1 COMFY_URL=http://host.docker.internal:8188
EXPOSE 8000
CMD ["python", "run.py", "serve", "--host", "0.0.0.0", "--jobs", "4"]
