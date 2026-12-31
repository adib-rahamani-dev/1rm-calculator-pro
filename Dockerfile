FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html manifest.json sw.js backup-2026-12-28.json /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
COPY 1rm/ /usr/share/nginx/html/1rm/
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
