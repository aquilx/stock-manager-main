# 关闭当前控制台窗口的"快速编辑模式"。
# 开着时，鼠标在黑色窗口里点一下就会进入"选择"状态，服务输出被卡住，网页会一直白屏。
# 由 启动服装库存.bat 调用；与 bat 共用同一个控制台窗口，只影响这个窗口。
$signature = @'
[DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr GetStdHandle(int nStdHandle);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetConsoleMode(IntPtr hConsoleHandle, out uint lpMode);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetConsoleMode(IntPtr hConsoleHandle, uint dwMode);
'@
try {
  $console = Add-Type -MemberDefinition $signature -Name ConsoleMode -Namespace QuickEdit -PassThru
  $handle = $console::GetStdHandle(-10)   # STD_INPUT_HANDLE
  $mode = 0
  if ($console::GetConsoleMode($handle, [ref]$mode)) {
    $ENABLE_QUICK_EDIT_MODE = 0x40
    $ENABLE_EXTENDED_FLAGS = 0x80
    $newMode = ($mode -bor $ENABLE_EXTENDED_FLAGS) -band (-bnot $ENABLE_QUICK_EDIT_MODE)
    [void]$console::SetConsoleMode($handle, [uint32]$newMode)
  }
} catch {
  # 关闭失败不影响启动
}
