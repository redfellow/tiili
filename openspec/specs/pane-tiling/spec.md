# pane-tiling Specification

## Purpose
Several terminal panes in the one tiili window, each with its own shell, laid out in an automatic grid that re-flows as panes open and close, with shortcuts to open, close and move focus between panes; focus styling, PTY sizing and starting folders follow the pane.

## Requirements

### Requirement: Multiple terminal panes
The window SHALL hold several terminal panes, each connected to its own shell session.

#### Scenario: Independent sessions
- **WHEN** two panes are open and the user types `echo a` in one
- **THEN** only that pane's shell receives the input and shows `a`

### Requirement: Automatic grid layout
Panes SHALL be laid out in a grid whose column count for n panes depends on the tiling mode from settings (Grid by default), as the Column count per tiling mode scenario sets out. In every mode rows SHALL be ceil(n / columns), filled left-to-right, top-to-bottom, and an unfilled last row SHALL stretch its panes to share the full width.

#### Scenario: Column count per tiling mode
- **WHEN** n panes are open
- **THEN** in Grid mode the column count fits the window's shape as the Grid fits the window requirement sets out, and is ceil(sqrt(n)) when the size is unknown; it is ceil(n / floor(sqrt(n))) in Wide grid, floor(sqrt(n)) in Tall grid, n in Side by side and 1 in Stacked

#### Scenario: Grid sizes
- **WHEN** 1, 2, 3, 4, 5 or 9 panes are open in Grid mode in a landscape window
- **THEN** the grid is 1×1, 2×1, 2×2, 2×2, 3×2 and 3×3 (columns × rows) respectively

#### Scenario: Tiling mode sizes
- **WHEN** 5 panes are open in Wide grid, Tall grid, Side by side or Stacked mode, in any window shape
- **THEN** the grid is 3×2, 2×3, 5×1 or 1×5 respectively

#### Scenario: Short last row stretches
- **WHEN** 3 panes are open in a landscape window
- **THEN** two panes sit side by side on the top row and the third fills the full width of the bottom row

#### Scenario: Close re-flows
- **WHEN** 4 panes are open and one is closed
- **THEN** the remaining 3 panes re-flow into the 3-pane layout

### Requirement: Pane shortcuts
The app SHALL open a new pane with ⌘T on macOS and Ctrl+Shift+T on Windows and Linux, close the focused pane with ⌘W / Ctrl+Shift+W, and focus pane N (1–9) of the shown tab with ⌘N on macOS and Alt+N on Windows and Linux. The digit SHALL be read from the physical key, so layouts that type digits with Shift (AZERTY) work too. Clicking a pane SHALL focus it. Closing the last pane SHALL close the window.

#### Scenario: Open and close
- **WHEN** the user presses the platform's new-pane shortcut, then the close shortcut
- **THEN** a new focused pane appears, and then it closes and the layout re-flows

#### Scenario: Focus by number
- **WHEN** three panes are open and the user presses ⌘2 (Alt+2 on Windows and Linux)
- **THEN** the second pane gets focus and the key is not sent to any shell

#### Scenario: Focus by number on AZERTY
- **WHEN** three panes are open on a French AZERTY keyboard and the user presses ⌘ with the 2 key, which types é
- **THEN** the second pane gets focus and the key is not sent to any shell

#### Scenario: Focus by number in a tab
- **WHEN** the shown tab has two panes and another tab has three, and the user presses ⌘3
- **THEN** nothing changes

#### Scenario: Last pane closed
- **WHEN** one pane is open and the user presses the close shortcut
- **THEN** the window closes

### Requirement: Focus by direction
⌥⌘+arrow on macOS and Alt+arrow on Windows and Linux (not Ctrl+Alt+arrow, a workspace key in GNOME, Cinnamon and Xfce) SHALL focus the pane on that side of the focused one, by where the panes sit on screen: of the panes wholly on that side, one sharing rows or columns with the focused pane SHALL win, then the closest, then the nearest by centre, then the first in grid order. At the edge nothing SHALL change. On macOS they SHALL be Shell menu items. No key SHALL reach the shell.

#### Scenario: Focus by direction
- **WHEN** four panes are open in a 2×2 grid, pane 1 has the focus and the user presses ⌥⌘→ (Alt+→ on Windows and Linux)
- **THEN** pane 2 gets focus and the shell receives nothing

#### Scenario: Short last row
- **WHEN** five panes are open, three over two, pane 5 (the right half of the last row) has the focus and the user presses ⌥⌘↑
- **THEN** pane 3, whose centre is nearest, gets focus

#### Scenario: Edge of the grid
- **WHEN** the focused pane is in the leftmost column and the user presses ⌥⌘←
- **THEN** the focus stays and the shell receives nothing

### Requirement: Next and previous pane
⌘] and ⌘[ on macOS and Ctrl+Shift+] and Ctrl+Shift+[ on Windows and Linux SHALL focus the next and previous pane of the shown tab in grid order, wrapping at either end. On macOS they SHALL be Shell menu items. The brackets SHALL be read by the character typed as well as by the US bracket keys, so on macOS a layout that types them with Option works too (⌥⌘9 is ⌘] on a Finnish Mac). No key SHALL reach the shell.

#### Scenario: Next and previous pane
- **WHEN** three panes are open, the third has the focus and the user presses ⌘]
- **THEN** the first pane gets focus

#### Scenario: Bracket typed with Option
- **WHEN** two panes are open on a Mac with a Finnish keyboard, the first has the focus and the user presses ⌥⌘9, which types ]
- **THEN** the second pane gets focus and the shell receives nothing

### Requirement: Pane numbers while the focus key is held
Holding ⌘ on macOS, or Alt on Windows and Linux, alone for 300 ms SHALL show each of the shown tab's first nine panes' numbers first in their chips. Releasing the key or leaving the window SHALL hide them; another key pressed before then SHALL keep them from showing. With the "Alt+1–9 and Alt+arrows focus panes" setting off, Alt SHALL not show them.

#### Scenario: Pane numbers
- **WHEN** three panes are open and the user holds ⌘ for half a second
- **THEN** their chips show 1, 2 and 3, and they go once ⌘ is released

#### Scenario: Quick shortcut
- **WHEN** the user presses ⌘2 at once
- **THEN** the second pane gets focus and no numbers show

### Requirement: PTY size follows the pane
Each pane SHALL send its own rows and columns to its pseudo-terminal when the layout or window size changes, sending at most one resize per pane after resizing settles and none when the size is unchanged.

#### Scenario: Each session its own size
- **WHEN** a pane is added beside an existing one
- **THEN** each session receives the rows and columns of its own pane

### Requirement: Focus appearance
Panes SHALL sit on `--term-gap` with 3 px gaps. The focused pane SHALL show a 2 px accent line on its top edge and the cursor style chosen in settings (a blinking block by default); other panes SHALL show a still, non-blinking outlined cursor whatever the Blink setting, and keep showing output.

#### Scenario: Focused pane shows accent line
- **WHEN** a pane gains focus
- **THEN** it shows a 2 px accent line on its top edge and the cursor style chosen in settings

#### Scenario: Inactive pane cursor does not blink
- **WHEN** Blink is on in settings and a pane loses focus
- **THEN** its cursor shows as a steady outline that does not blink, and it blinks again when the pane regains focus

#### Scenario: Inactive pane keeps streaming
- **WHEN** a pane without focus receives output
- **THEN** the output appears in that pane while it stays dimmed

#### Scenario: Background stays solid
- **WHEN** a pane loses focus
- **THEN** its title chip and text fade to the inactive opacity and its background keeps the full terminal background colour

#### Scenario: Hovered pane undims
- **WHEN** mouseover highlight is on and the pointer is over a pane without focus
- **THEN** that pane's content shows at full opacity and colour

### Requirement: New pane working directory
A new pane SHALL start in the focused pane's working directory on macOS and Linux, and in the home folder on Windows or when that directory cannot be read.

#### Scenario: Inherit directory
- **WHEN** on macOS or Linux the focused shell is in `/tmp` and the user opens a new pane
- **THEN** the new shell starts in `/tmp`

### Requirement: Inactive pane dimming
In panes without focus only the content (title chip and terminal text) SHALL be faded to the inactive opacity from settings and, when Desaturate is on, lose most of its colour; the pane background SHALL stay solid. When mouseover highlight is on, the pane under the pointer SHALL show its content at full opacity and colour and a faint accent line on its top edge.

#### Scenario: Desaturate removes colour from inactive content
- **WHEN** Desaturate is on and a pane loses focus
- **THEN** its title chip and text lose most of their colour while its background keeps the terminal background colour

#### Scenario: Hovered pane shows faint accent line
- **WHEN** mouseover highlight is on and the pointer is over a pane without focus
- **THEN** that pane shows a faint accent line on its top edge

### Requirement: Grid re-flow
Opening or closing a pane, changing the tiling mode, or a settled window resize that changes Grid mode's choice SHALL re-flow the grid layout.

#### Scenario: Tiling mode change re-flows
- **WHEN** 5 panes are open in Grid mode in a landscape window and the tiling mode is changed to Stacked
- **THEN** the panes re-flow from 3×2 to 1×5

#### Scenario: Settled resize re-flows
- **WHEN** 2 panes sit side by side in Grid mode and the window is resized to a clearly portrait shape
- **THEN** once the resize has settled the panes re-flow to one above the other, and not during the drag

### Requirement: Pane zoom
The app SHALL zoom the focused terminal pane's font size one pixel per press within 6–48 px, and reset it to the Settings font size with the keys its scenarios name; Ctrl or ⌘ with the mouse wheel zooms the pane under the pointer the same way. Zoom SHALL affect only the focused pane, SHALL NOT be saved or change the Settings font size, and the keys SHALL NOT reach the shell. The pane's PTY SHALL follow its new size.

#### Scenario: Zoom keys
- **WHEN** the user presses ⌘+ or ⌘= / ⌘− / ⌘0 on macOS, or Ctrl++ or Ctrl+= / Ctrl+− / Ctrl+0 on Windows and Linux
- **THEN** the focused pane zooms in / zooms out / returns to the Settings font size

#### Scenario: Zoom with the wheel
- **WHEN** the user turns the mouse wheel up / down over a terminal pane while holding Ctrl on Windows and Linux, or ⌘ on macOS
- **THEN** that pane zooms in / out one pixel per notch (a touchpad's small scrolls add up to a step), the pane does not scroll and its shell gets no wheel event

#### Scenario: Zoom limits
- **WHEN** a pane is at 48 px and the user zooms in, or at 6 px and the user zooms out
- **THEN** its font size stays where it is

#### Scenario: Zoom in one pane
- **WHEN** two panes are open at font size 14 and the user presses ⌘+ (Ctrl++ on Windows and Linux) twice in the first
- **THEN** the first pane draws at 16 px, the second stays at 14 px, and no key reaches either shell

#### Scenario: Reset zoom
- **WHEN** a pane is zoomed to 11 px and the user presses ⌘0 (Ctrl+0)
- **THEN** the pane returns to the Settings font size

#### Scenario: Zoom not saved
- **WHEN** a pane is zoomed and the app restarts
- **THEN** every pane starts at the Settings font size

### Requirement: New window
tiili SHALL open a new window with ⌘N on macOS and Ctrl+Shift+N on Windows and Linux: a full tiili window with its own top bar, grid, panes and shortcuts, holding one pane that starts in the focused pane's folder, cascaded from the focused window. Every pane requirement applies to each window on its own; "the window" means the pane's own window.

#### Scenario: Shell menu opens a window
- **WHEN** the user chooses New Window from the Shell menu on macOS
- **THEN** a new tiili window opens just as with ⌘N

#### Scenario: Open a second window
- **WHEN** the focused pane is in `~/work/tiili` and the user presses ⌘N on macOS
- **THEN** a new tiili window opens offset from the focused one with one pane whose shell starts in `~/work/tiili`

#### Scenario: Shortcuts act in their own window
- **WHEN** two windows are open and the user presses ⌘T in the focused one
- **THEN** a pane opens only in the focused window

### Requirement: Closing a window
Closing a window, by its close button or by closing its last pane, SHALL end that window's shells and close only that window; its close button SHALL first ask as Confirm closing says. When the last window closes, tiili SHALL quit, on macOS too.

#### Scenario: Close one of two windows
- **WHEN** two windows are open and the user closes one
- **THEN** that window's shells end and the other window and its shells stay

#### Scenario: Last window closes
- **WHEN** the last open window closes
- **THEN** tiili quits

### Requirement: Move a pane to another window
The pane's right-click menu and the macOS Shell menu SHALL offer Move to New Window (⌃⌘N on macOS, Ctrl+Alt+Shift+N on Windows and Linux) and Move to Window, a submenu of the other open windows with no shortcut. Moving SHALL add the pane last in the target window's shown tab, bring that window to the front and focus the pane.

#### Scenario: Move to an existing window
- **WHEN** two windows are open, one whose focused pane is in repository `härvääjä`, and the user chooses Move to Window ▸ `härvääjä` for a pane
- **THEN** the pane appears last in that window's grid, the window comes to the front and the pane is focused

#### Scenario: Target has tabs
- **WHEN** the target window has two tabs and shows the second
- **THEN** the pane lands last in the second tab

### Requirement: Window names in Move to Window
Each Move to Window entry SHALL name its window by that window's focused pane chip text, with ` (2)`, ` (3)` and so on added when entries would read the same.

#### Scenario: Duplicate window names
- **WHEN** two other windows both have a focused pane in repository `tiili`
- **THEN** the submenu lists `tiili` and `tiili (2)`

### Requirement: A moved pane keeps its session
A moved terminal pane SHALL keep its running shell, scrollback, folder, tint and chip, show output written during the move, and tell the shell its new size so full-screen programs redraw. The shell SHALL then belong to the target window. A moved Heynote pane SHALL save its notes and reopen in the target window.

#### Scenario: Move to a new window

- **WHEN** a window has two terminal panes and the user presses ⌃⌘N in one running `vim`
- **THEN** a new window opens holding that pane, `vim` keeps running and redraws there, and the source window keeps the other pane

#### Scenario: Scrollback and output during the move
- **WHEN** a pane whose shell is printing output is moved to another window
- **THEN** the target pane shows the earlier scrollback followed by everything the shell wrote, with nothing lost or repeated

#### Scenario: Heynote pane moves
- **WHEN** the user moves a Heynote pane to another window
- **THEN** its notes are saved and Heynote reopens in the target window showing them

#### Scenario: Moved shell follows its window
- **WHEN** a moved pane's shell changes folder, runs a program or exits, or the target window closes
- **THEN** the chip and tint update in the target window, the pane closes there on exit, and closing the target window ends the shell

### Requirement: Moving a window's last pane
Moving a window's last pane out SHALL close that window without ending the moved shell. Move to New Window on a window's only pane SHALL do nothing.

#### Scenario: Last pane moves out
- **WHEN** a window's only pane is moved to another window
- **THEN** the source window closes and the moved shell keeps running

#### Scenario: Only pane to a new window
- **WHEN** a window has one pane and the user chooses Move to New Window
- **THEN** nothing happens

### Requirement: Window title follows the focused pane
Each tiili window's title, as shown by the system's window switcher and taskbar, SHALL read the focused pane's title followed by ` — tiili >_`, or `tiili >_` when the focused pane has no title. The title SHALL update when focus moves to another pane, when the focused pane's title changes and when the focused pane closes or moves away.

#### Scenario: Pane title is what its chip names
- **WHEN** the focused pane's program has set no title and its foreground process is `htop`
- **THEN** the window title uses the name its chip shows as running, the program's title if set, else the foreground process name, and reads `htop — tiili >_`

#### Scenario: Focused pane runs a program
- **WHEN** the focused pane's program has set the title `vim README.md`
- **THEN** the window title reads `vim README.md — tiili >_`

#### Scenario: No title
- **WHEN** the focused pane is a Heynote pane or its shell has not reported a title
- **THEN** the window title reads `tiili >_`

#### Scenario: Focus moves
- **WHEN** the user moves focus from a pane running `vim` to one running `htop`
- **THEN** the window title changes to `htop — tiili >_`

#### Scenario: Focused pane closes or moves away
- **WHEN** the focused pane closes or moves to another window and focus passes to a pane running `vim`
- **THEN** the window title changes to `vim — tiili >_`

### Requirement: Pane motion
When panes are opened, closed, re-flowed, reset or swapped, each pane SHALL animate from its old place and size to its new one, and a new or closing pane SHALL animate in or out, with the timings its scenarios set. When the OS asks for reduced motion, the change SHALL apply instantly. Dragging a divider SHALL stay instant.

#### Scenario: Panes glide to new places
- **WHEN** panes are opened, closed, re-flowed, reset or swapped
- **THEN** each pane glides from its old place and size to its new one with an ease-out motion in about 280 ms

#### Scenario: Opening a pane animates
- **WHEN** 2 panes are open and the user opens a third
- **THEN** the new pane rises, grows and fades into its place with a slight spring in about 380 ms, and the panes that move glide to their new places

#### Scenario: Closing a pane animates
- **WHEN** a pane is closed
- **THEN** it shrinks and fades out above the other panes in about 180 ms, its terminal staying visible until then, while the remaining panes glide to fill the grid

#### Scenario: Swap animates
- **WHEN** two panes swap
- **THEN** each slides from its old place to the other's

#### Scenario: Gliding text scales evenly
- **WHEN** a pane shrinks to half its width because another pane opens
- **THEN** its terminal re-wraps once and its text shrinks gradually over the glide without stretching, and its title keeps its size

#### Scenario: Reduced motion
- **WHEN** the OS asks for reduced motion and a pane opens, closes or swaps
- **THEN** the panes take their new places instantly
- **THEN** the column widths are kept and the rows are equal

#### Scenario: Divider drag stays instant
- **WHEN** the user drags a divider
- **THEN** the panes follow it instantly, without the glide

### Requirement: Gliding pane content scaling
While a pane glides, its terminal and title SHALL scale evenly rather than stretch. The terminal's line wrapping SHALL change once at the start, and its text SHALL then scale smoothly from its old size to its new one, while the title keeps a constant size. Each pane's PTY SHALL be resized once, to its final size.

#### Scenario: Gliding pane keeps its proportions
- **WHEN** a pane grows to twice its width because another pane closes
- **THEN** its terminal and title are never drawn stretched or squashed during the glide

### Requirement: Zen mode
Each window SHALL have a Zen mode that shows only one pane, centred horizontally at the Zen width and full height of the pane area, with the window background on both sides. Other panes SHALL stay open, hidden, keeping their shells, output and PTY size. Leaving Zen SHALL restore the grid with its order, sizes and tiling mode, each pane drawn in the theme in use, also when the theme changed while it was hidden. With one pane, Zen SHALL still apply, narrowing that pane to the Zen width so a wide window keeps its text to a readable width.

#### Scenario: Enter and leave
- **WHEN** three panes are open and the user turns Zen on in the second, then off
- **THEN** only the second pane shows centred, and afterwards the grid returns as it was

#### Scenario: Width clamp
- **WHEN** the Zen width is 140 columns and the window's pane area is narrower than 140 columns plus margins
- **THEN** the Zen pane is 90% of the pane area wide

#### Scenario: One pane
- **WHEN** one pane is open and the user turns Zen on
- **THEN** that pane shows centred at the Zen width, and turning Zen off lets it fill the window again

#### Scenario: Last-but-one closed
- **WHEN** Zen is on with two panes and the hidden one closes
- **THEN** Zen stays on and the remaining pane shows centred at the Zen width

#### Scenario: Theme changed while hidden
- **WHEN** Settings previews another theme, the user turns Zen on in one of two panes, discards Settings and turns Zen off
- **THEN** both panes show the saved theme's colours without waiting for output

### Requirement: Zen toggle
Each pane's title row SHALL have a Zen icon at its right end, shown while the pointer is over the pane or while it carries the attention dot, also with one pane, lit in the accent colour while that pane is in Zen, with tooltip "Zen mode" and the shortcut. Clicking it, double-clicking the title row, ⇧⌘↩ on macOS, Ctrl+Shift+Enter on Windows and Linux, and Shell ▸ Zen Mode on macOS SHALL toggle Zen for the focused pane. The shortcut SHALL not reach the shell.

#### Scenario: Shortcut toggles
- **WHEN** two panes are open and the user presses Ctrl+Shift+Enter on Linux
- **THEN** the focused pane enters Zen and the shell receives nothing

#### Scenario: Icon on hover
- **WHEN** two panes are open and the pointer is over the first
- **THEN** the first pane shows the Zen icon and the second keeps an empty space where it would be

#### Scenario: Dot keeps the icon shown
- **WHEN** Zen is on, a hidden pane rings the bell and the pointer is outside the Zen pane
- **THEN** the lit Zen icon shows with its dot

### Requirement: Zen follows focus
While Zen is on, focusing a pane by number or by the attention shortcut SHALL show the newly focused pane in Zen. Closing or minimizing the Zen pane, opening a new pane from the user, or restoring a minimized pane SHALL end Zen and show the grid; no other pane SHALL take the Zen pane's place. A pane opened through pane control SHALL join the hidden grid without changing the Zen pane. Moving the Zen pane to another window SHALL end Zen in this window; the pane arrives normal.

#### Scenario: Focus by number in Zen
- **WHEN** Zen shows pane 1 and the user presses ⌘3
- **THEN** pane 3 is shown in Zen

#### Scenario: Zen pane closed
- **WHEN** Zen shows pane 1 of three and the user closes it
- **THEN** Zen ends and the grid shows the other two panes

#### Scenario: Zen pane minimized
- **WHEN** Zen shows pane 1 of three and the user minimizes it
- **THEN** Zen ends and the grid shows the other two panes

#### Scenario: New pane in Zen
- **WHEN** Zen is on and the user presses ⌘T
- **THEN** Zen ends and the grid shows with the new pane focused

#### Scenario: Agent opens a pane
- **WHEN** Zen is on and `tiili open` opens a pane in this window
- **THEN** the Zen pane stays shown and the new pane is hidden in the grid

### Requirement: Tabs
A window SHALL hold one or more tabs and show one. Each tab SHALL have its own grid layout, order, column and row sizes and focused pane; the tiling mode SHALL follow Settings for all tabs. Shells in hidden tabs SHALL keep running, and their terminals SHALL keep their size while hidden and refit once when shown. Tabs SHALL only be created by the user.

#### Scenario: Separate grids
- **WHEN** tab 1 has three panes and tab 2 has one, and the user switches to tab 2
- **THEN** one pane fills the grid, and switching back shows the three panes with their sizes and focus as before

#### Scenario: Hidden shells keep running
- **WHEN** a command prints output in a hidden tab
- **THEN** the output is in the pane when the tab is shown, and the shell never got a tiny size

### Requirement: Tab lifecycle
A new tab SHALL open beside the shown tab with one pane in the focused pane's folder and be shown. The pane's right-click menu SHALL offer New Tab, which opens one, whatever the number of panes. Closing a tab's last pane SHALL close the tab; closing a window's last tab SHALL close the window.

#### Scenario: Last pane of a tab
- **WHEN** a window has two tabs and the user closes the only pane of the shown tab
- **THEN** that tab closes and the other tab is shown

#### Scenario: New Tab from a one-pane tab
- **WHEN** a window has one tab with one pane and the user chooses New Tab from the pane's right-click menu
- **THEN** a new tab opens beside it with a fresh pane and is shown, and the first tab keeps its pane

### Requirement: Tab shortcuts
New tab SHALL be ⇧⌘T on macOS and Ctrl+Alt+Shift+T on Windows and Linux. Next/previous tab SHALL be ⇧⌘] / ⇧⌘[ and Ctrl+Tab / Ctrl+Shift+Tab on macOS, Ctrl+Tab / Ctrl+Shift+Tab and Ctrl+PageDown / Ctrl+PageUp elsewhere, wrapping. Moving the focused pane to the next/previous tab SHALL be ⌃⇧⌘] / ⌃⇧⌘[ and Ctrl+Shift+PageDown / Ctrl+Shift+PageUp. On macOS they SHALL be Shell menu items, and the brackets SHALL be read by the character typed as well. No key SHALL reach the shell.

#### Scenario: Next tab
- **WHEN** a Linux window has two tabs and the user presses Ctrl+PageDown on the second
- **THEN** the first tab is shown and the shell receives nothing

#### Scenario: Ctrl+Tab on Windows and Linux
- **WHEN** a Windows window has two tabs and the user presses Ctrl+Tab on the first
- **THEN** the second tab is shown and the shell receives nothing

#### Scenario: Move pane to next tab
- **WHEN** the user presses ⌃⇧⌘] in a pane of the first of two tabs
- **THEN** the pane moves last into the second tab's grid, that tab is shown and the pane is focused

#### Scenario: Tab key typed with Option
- **WHEN** a Mac with a Finnish keyboard has two tabs and the user presses ⇧⌥⌘9, which types }, on the first
- **THEN** the second tab is shown and the shell receives nothing

### Requirement: Move a pane to another tab
The pane's right-click menu SHALL offer Move to Tab ▸, listing the window's other tabs and, when the pane's tab has more than one pane, New Tab. Dragging a pane's grab strip onto a tab in the strip SHALL move it there. A moved pane SHALL keep its shell and scrollback, join the target grid last, and that tab SHALL be shown with the pane focused.

#### Scenario: Move to New Tab
- **WHEN** a tab has two panes and the user chooses Move to Tab ▸ New Tab on one
- **THEN** a new tab holds that pane alone and the old tab keeps the other

### Requirement: Pane close icon
Each pane's title row SHALL have a close icon at its right end, set apart from the Minimize and Zen icons by a 12 px gap and at least 20 × 18 px, shown only while the pointer is over the pane, hidden with one pane, with tooltip "Close pane" and the platform's close shortcut. Clicking it SHALL close that pane, asking first as Confirm closing says, whichever pane has focus, and the layout SHALL re-flow.

#### Scenario: Close on hover
- **WHEN** two panes are open and the pointer is over the first
- **THEN** the first pane shows the close icon and the second does not

#### Scenario: Closes the clicked pane
- **WHEN** pane 2 has focus and the user clicks pane 1's close icon while pane 1 is at its prompt
- **THEN** pane 1 closes and pane 2 keeps the focus

#### Scenario: Apart from Zen
- **WHEN** the pointer is over a pane of two
- **THEN** a 12 px gap separates its close icon from its Zen icon

### Requirement: Confirm closing
Closing a pane (the close shortcut, its close icon or its badge's Close), a tab (Close Tab or its ✕), a window (its close button) or quitting tiili (⌘Q on macOS) SHALL ask first as the "Confirm closing" setting says: When busy (the default) when one of the panes that close is busy, and for a tab of more than one pane; Always whenever a pane closes with it; Never not at all. Closes tiili makes itself SHALL never ask.

#### Scenario: Close a pane running a build
- **WHEN** `npm run build` runs in the focused pane and the user presses the close shortcut
- **THEN** a dialog says "npm run build is still running in this pane." with Cancel focused, and the pane closes only after Close

#### Scenario: Idle pane closes at once
- **WHEN** the focused pane is at its shell's prompt and the user presses the close shortcut
- **THEN** the pane closes without asking

#### Scenario: Escape cancels
- **WHEN** the close dialog shows and the user presses Escape
- **THEN** the dialog closes, the pane stays and the focused pane has the keyboard

#### Scenario: Don't ask again
- **WHEN** the user ticks "Don't ask again" and chooses Close
- **THEN** the pane closes and Confirm closing is saved as Never, so the next close does not ask

#### Scenario: Close a window with an agent running
- **WHEN** `claude` runs in one pane of a window and the user clicks the window's close button
- **THEN** a dialog says "claude is still running in this window." and the window closes only after Close Window

#### Scenario: Quit with a server running
- **WHEN** `npm run dev` runs in a pane of any window and the user presses ⌘Q
- **THEN** the focused window comes forward with "Quit tiili?" naming `npm run dev`, and tiili quits only after Quit

#### Scenario: tiili's own closes
- **WHEN** a busy pane is closed by `tiili close`, moved to another window, or its window closes because its last pane went
- **THEN** nothing asks

#### Scenario: Never asks
- **WHEN** Confirm closing is Never and the user closes a tab whose two panes run builds
- **THEN** the tab closes without asking

### Requirement: Busy panes
A pane SHALL be busy while a program other than its shell runs in it, coding agents included: on macOS and Linux while a process group other than the shell's is in front of its terminal; on Windows while its shell's integration reports a command line or a program its shell started still runs. A pane started with a program of its own (`tiili open -- claude`) SHALL be busy while that program runs. A busy pane SHALL be named by the command line its shell reported, else by its program's name.

#### Scenario: Back at the prompt
- **WHEN** `sleep 30` runs in a pane and the user interrupts it
- **THEN** the pane is no longer busy

#### Scenario: Agent pane
- **WHEN** a pane was opened with `tiili open -- claude`
- **THEN** it is busy, named `claude`, until claude exits

### Requirement: Close dialog
The question before closing SHALL be one dialog titled for what closes ("Close this pane?", "Close this tab?", "Close this window?", "Quit tiili?"). It SHALL name what runs and say which panes and shells end. It SHALL have Cancel, which has the focus and which Escape chooses, a Close button named for what closes, and a "Don't ask again" box that, with Close, sets Confirm closing to Never. Cancel SHALL leave everything open.

#### Scenario: Several programs
- **WHEN** `make` and `npm run dev` run in a window's panes and the user closes it
- **THEN** the dialog says "make and npm run dev are still running in this window."

#### Scenario: One pane
- **WHEN** only one pane is open
- **THEN** it shows no close icon

### Requirement: Grid fits the window
In Grid mode the columns SHALL be chosen from the pane area's size in character cells so each pane is closest to an 80×24 terminal shape, with a small penalty for empty cells, avoiding panes under 60 columns when another layout exists. The choice SHALL only change when the shape is clearly past the threshold, so it does not flip back and forth.

#### Scenario: Portrait windows get rows
- **WHEN** 2 or 3 panes are open in Grid mode in a portrait window about 790 px wide
- **THEN** the grid is 1×2 or 1×3 respectively

#### Scenario: Hysteresis
- **WHEN** the window's shape moves only slightly past the point where another layout would score best
- **THEN** the grid keeps its current layout

#### Scenario: Restore keeps divider sizes
- **WHEN** a session saved with a Grid layout and dragged divider sizes is restored
- **THEN** the panes reopen in the saved columns × rows with the saved sizes

#### Scenario: Settings picture follows the window
- **WHEN** the settings dialogue opens in a portrait window
- **THEN** the Grid tile's picture shows Grid mode's layout for that window's shape
