# SamsungMapleFin install server: plain-HTTP widgetlist.xml + widget zip for the TV's
# "User Application Synchronization" (the TV always requests http://<IP>/widgetlist.xml on port 80).
FROM alpine:3.20
RUN apk add --no-cache curl jq busybox-extras \
 && printf '.xml:text/xml\n.zip:application/zip\n.txt:text/plain\n' > /etc/httpd.conf
COPY run.sh /run.sh
EXPOSE 80
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1/widgetlist.xml >/dev/null || exit 1
CMD ["sh", "/run.sh"]
