param(
    [string]$VpsHost = '76.13.115.72',
    [string]$SshUser = 'root'
)

$ErrorActionPreference = 'Stop'
$sshKey = Join-Path $env:USERPROFILE '.ssh\hostinger_deploy'
if (-not (Test-Path -LiteralPath $sshKey)) {
    throw "Cle SSH introuvable : $sshKey"
}

Write-Host 'WhatsApp Meta - secret de signature du webhook'
Write-Host "Copiez le secret de votre application Meta (Parametres de l'application > General)."
$secure = Read-Host 'App Secret Meta (32 caracteres hexadecimaux)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $appSecret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
if ($appSecret -notmatch '^[a-fA-F0-9]{32}$') {
    throw "Format incorrect. Utilisez App Secret, et non le jeton d'acces ou le jeton de verification."
}

$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($appSecret))
$appSecret = $null
$remoteScript = @'
import base64
import datetime
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

secret = base64.b64decode('__SECRET__').decode()
if not re.fullmatch(r'[a-fA-F0-9]{32}', secret):
    raise RuntimeError('Secret Meta invalide.')
path = Path('/etc/konzocrm/server.env')
original = path.read_text()
stat = path.stat()
line = 'WHATSAPP_APP_SECRET=' + secret
pattern = re.compile(r'^WHATSAPP_APP_SECRET=.*$', re.MULTILINE)
updated = pattern.sub(lambda match: line, original) if pattern.search(original) else original.rstrip('\n') + '\n' + line + '\n'

stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = path.with_name(path.name + '.before-whatsapp-' + stamp)
shutil.copy2(path, backup)
os.chmod(backup, 0o600)
fd, temp_name = tempfile.mkstemp(prefix='.server.env.', dir=str(path.parent))
try:
    with os.fdopen(fd, 'w') as output:
        output.write(updated)
        output.flush()
        os.fsync(output.fileno())
    os.chmod(temp_name, stat.st_mode & 0o777)
    os.chown(temp_name, stat.st_uid, stat.st_gid)
    os.replace(temp_name, path)
finally:
    if os.path.exists(temp_name):
        os.unlink(temp_name)

try:
    subprocess.run(['systemctl', 'restart', 'konzocrm'], check=True, timeout=30)
    for attempt in range(10):
        try:
            request = urllib.request.Request(
                'https://konzocrm.com/api/chatbot/whatsapp/webhook',
                data=b'{}',
                headers={'Content-Type': 'application/json'},
                method='POST',
            )
            urllib.request.urlopen(request, timeout=10)
        except urllib.error.HTTPError as error:
            if error.code == 401:
                break
        except Exception:
            pass
        time.sleep(2)
    else:
        raise RuntimeError('La verification de signature WhatsApp ne repond pas comme prevu.')
except Exception:
    shutil.copy2(backup, path)
    os.chmod(path, stat.st_mode & 0o777)
    os.chown(path, stat.st_uid, stat.st_gid)
    subprocess.run(['systemctl', 'restart', 'konzocrm'], check=False, timeout=30)
    raise

print('Secret Meta installe et verification de signature active. Aucun message envoye.', flush=True)
'@

$remoteScript = $remoteScript.Replace('__SECRET__', $encoded)
$encoded = $null
$sshTarget = "${SshUser}@${VpsHost}"
$sshArgs = @('-i', $sshKey, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=8', '-o', 'StrictHostKeyChecking=yes', $sshTarget, 'python3 -')
$remoteScript | & ssh @sshArgs
if ($LASTEXITCODE -ne 0) {
    throw 'Installation interrompue. La configuration precedente a ete conservee ou restauree.'
}
