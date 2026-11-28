# Install server

Serves the latest SamsungMapleFin release over plain HTTP for the TV's
*User Application Synchronization*. The TV always fetches `http://<IP>/widgetlist.xml` on port 80,
with the bare IP as host name, so this must run on a machine with that IP and port 80 free.
It refreshes the widget from the GitHub releases every 30 minutes.

```sh
docker build -t samsungmaplefin-install install-server
docker run -d --name samsungmaplefin-install --restart unless-stopped \
  -p 80:80 -e PUBLIC_IP=192.168.1.20 samsungmaplefin-install
```

`PUBLIC_IP` is the address you type into the TV (*Settings → Developer → IP Address setup*).
Optional: `REFRESH` (seconds, default 1800), `REPO` (default `SamsungMapleFin/samsung-maplefin`).
