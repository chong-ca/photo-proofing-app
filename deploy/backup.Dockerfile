FROM postgres:16-alpine
RUN apk add --no-cache bash rclone
WORKDIR /opt/trap-anh
COPY scripts/backup-db.sh scripts/
COPY deploy/backup.sh deploy/
USER postgres
ENTRYPOINT ["bash", "deploy/backup.sh"]
CMD ["loop"]
