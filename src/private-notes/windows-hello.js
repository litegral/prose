import { Platform } from 'obsidian';

export const HELLO_KEY = 'litegral-style:hello'; // this device's copy of the key, opened by Windows Hello

// Windows Hello, through PowerShell because plugins cannot call it directly. Windows keeps a private key that
// signs only after a face, fingerprint or PIN check, and the signature is what opens this device's copy of the key.
const HELLO_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.KeyCredentialManager, Windows.Security.Credentials, ContentType = WindowsRuntime]
$null = [Windows.Security.Credentials.KeyCredentialRetrievalResult, Windows.Security.Credentials, ContentType = WindowsRuntime]
$null = [Windows.Security.Credentials.KeyCredential, Windows.Security.Credentials, ContentType = WindowsRuntime]
$null = [Windows.Security.Credentials.KeyCredentialOperationResult, Windows.Security.Credentials, ContentType = WindowsRuntime]
# PowerShell cannot pass Windows buffers around itself, so these calls go through .NET reflection.
$buffers = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions].GetMethods() | Where-Object { $_.GetParameters().Count -eq 1 }
$toBuffer = @($buffers | Where-Object { $_.Name -eq 'AsBuffer' })[0]
$toBytes = @($buffers | Where-Object { $_.Name -eq 'ToArray' })[0]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$forResult = @($asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$forAction = @($asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Result($operation, $type) {
  $task = $forResult.MakeGenericMethod($type).Invoke($null, @($operation))
  $raised = $false
  while (-not $task.IsCompleted) {
    if ($env:PROSE_ACTION -ne 'supported' -and -not $raised) {
      $window = [Prose.Window]::FindWindow('Credential Dialog Xaml Host', $null)
      if ($window -ne [IntPtr]::Zero) { $raised = [Prose.Window]::SetForegroundWindow($window) }
    }
    Start-Sleep -Milliseconds 60
  }
  $task.Result
}
$manager = [Windows.Security.Credentials.KeyCredentialManager]
$name = $env:PROSE_NAME
if ($env:PROSE_ACTION -eq 'supported') {
  Write-Output ('OK ' + (Wait-Result ($manager::IsSupportedAsync()) ([bool])))
  exit
}
if ($env:PROSE_ACTION -eq 'delete') {
  $forAction.Invoke($null, @($manager::DeleteAsync($name))).Wait()
  Write-Output 'OK '
  exit
}
# The Windows prompt can open behind other windows, so it is brought to the front.
Add-Type -Namespace Prose -Name Window -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string className, string title); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);'
if ($env:PROSE_ACTION -eq 'create') {
  $found = Wait-Result ($manager::RequestCreateAsync($name, [Windows.Security.Credentials.KeyCredentialCreationOption]::ReplaceExisting)) ([Windows.Security.Credentials.KeyCredentialRetrievalResult])
} else {
  $found = Wait-Result ($manager::OpenAsync($name)) ([Windows.Security.Credentials.KeyCredentialRetrievalResult])
}
if ($found.Status -ne 'Success') { Write-Output ('ERR ' + $found.Status); exit }
$challenge = $toBuffer.Invoke($null, @(, [Convert]::FromBase64String($env:PROSE_CHALLENGE)))
$signing = [Windows.Security.Credentials.KeyCredential].GetMethod('RequestSignAsync').Invoke($found.Credential, @($challenge))
$signed = Wait-Result $signing ([Windows.Security.Credentials.KeyCredentialOperationResult])
if ($signed.Status -ne 'Success') { Write-Output ('ERR ' + $signed.Status); exit }
Write-Output ('OK ' + [Convert]::ToBase64String($toBytes.Invoke($null, @($signed.Result))))
`;

export class WindowsHello {
  constructor(app) {
    this.name = `Prose by Litegral ${app.appId}`;
  }

  // Asks Windows once; later calls reuse the answer.
  supported() {
    if (!Platform.isWin || !Platform.isDesktopApp) return Promise.resolve(false);
    this.support ??= this.run('supported').then((answer) => answer === 'True', () => false);
    return this.support;
  }

  create(challenge) { return this.run('create', challenge); }
  sign(challenge) { return this.run('sign', challenge); }
  remove() { return this.run('delete'); }

  run(action, challenge = '') {
    const { execFile } = require('child_process');
    const shell = `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const env = { ...process.env, PROSE_ACTION: action, PROSE_NAME: this.name, PROSE_CHALLENGE: challenge };
    return new Promise((resolve, reject) => {
      execFile(shell, ['-NoProfile', '-NonInteractive', '-Command', HELLO_SCRIPT],
        { env, windowsHide: true, timeout: 120000 }, (err, stdout, stderr) => {
          const [, state, value] = /^(OK|ERR) (.*)$/m.exec(String(stdout).replace(/\r/g, '')) ?? [];
          if (state === 'OK') return resolve(value.trim());
          if (!value) console.error('Prose: Windows Hello', err, stderr);
          const error = new Error(value ? `Windows Hello: ${value}` : 'Windows Hello did not answer');
          error.canceled = value === 'UserCanceled';
          return reject(error);
        });
    });
  }
}

export const isCanceled = (err) => !!err?.canceled;
