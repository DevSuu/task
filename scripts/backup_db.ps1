# backup_db.ps1
$BackupDir = "F:\docker\task_management\backups"
$Date = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupFile = "$BackupDir\db_backup_$Date.sql"

Write-Host "Starting database backup to $BackupFile..." -ForegroundColor Cyan

# Run pg_dump inside the docker container
docker exec task_management-db-1 pg_dump -U postgres taskflow > $BackupFile

if ($LASTEXITCODE -eq 0) {
    Write-Host "Backup completed successfully!" -ForegroundColor Green
} else {
    Write-Host "Backup failed! Please check if the database container is running." -ForegroundColor Red
    exit $LASTEXITCODE
}

# Clean up backups older than 7 days
Write-Host "Cleaning up old backups..." -ForegroundColor Yellow
Get-ChildItem $BackupDir -Filter "db_backup_*.sql" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item
Write-Host "Cleanup done." -ForegroundColor Green
