
param(
    [Parameter(Mandatory=$true)]
    [string]$OutputPath,

    [Parameter(Mandatory=$true)]
    [ValidateSet("Capture", "Preview")]
    [string]$Mode
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if ($Mode -eq "Capture") {
    $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds

    $bitmap = New-Object System.Drawing.Bitmap(
        $screen.Width,
        $screen.Height
    )

    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

    try {
        $graphics.CopyFromScreen(
            $screen.Location,
            [System.Drawing.Point]::Empty,
            $screen.Size
        )

        $bitmap.Save(
            $OutputPath,
            [System.Drawing.Imaging.ImageFormat]::Png
        )
    }
    finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }

    exit 0
}

if ($Mode -eq "Preview") {
    $form = New-Object System.Windows.Forms.Form
    $form.Text = "Screenshot Preview"
    $form.WindowState = [System.Windows.Forms.FormWindowState]::Maximized
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.BackColor = [System.Drawing.Color]::Black
    $form.KeyPreview = $true

    $picture = New-Object System.Windows.Forms.PictureBox
    $picture.Dock = [System.Windows.Forms.DockStyle]::Fill
    $picture.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
    $picture.BackColor = [System.Drawing.Color]::Black

    $image = [System.Drawing.Image]::FromFile($OutputPath)
    $picture.Image = $image

    $form.Controls.Add($picture)

    # Escape allows manual closure; upload completion closes it automatically.
    $form.Add_KeyDown({
        if ($_.KeyCode -eq [System.Windows.Forms.Keys]::Escape) {
            $form.Close()
        }
    })

    try {
        [System.Windows.Forms.Application]::Run($form)
    }
    finally {
        $picture.Image = $null
        $image.Dispose()
        $form.Dispose()
    }
}
