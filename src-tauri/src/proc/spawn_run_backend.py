"""matplotlib backend for programs started with Run in SPAWN.

SPAWN points matplotlib at this module (MPLBACKEND=module://spawn_run_backend)
so that `plt.show()` puts the chart in the results, in order with what the
program prints, instead of opening a separate window and waiting for it to
be closed.

A figure is drawn with Agg, the same renderer `savefig` uses, and sent as a
PNG inside an escape sequence on stdout. SPAWN takes the sequence out of the
output and shows the picture in its place. Nothing here is used when the
same program is run from a terminal.
"""

from __future__ import annotations

import base64
import io
import json
import os
import sys

from matplotlib import rcParams
from matplotlib._pylab_helpers import Gcf
from matplotlib.backend_bases import FigureManagerBase, _Backend
from matplotlib.backends.backend_agg import FigureCanvasAgg

# Operating System Command, a private number, then a name: nothing a program
# prints by accident, and terminals ignore unknown OSC sequences whole.
MARK_START = "\x1b]7770;sp-chart;"
MARK_END = "\x07"


def _apply_theme() -> None:
    """Draw on the editor theme's colours, as the Interactive Console does."""
    raw = os.environ.get("SPAWN_PLOT_THEME")
    if not raw:
        return
    try:
        from cycler import cycler  # ships with matplotlib

        t = json.loads(raw)
        rcParams["figure.facecolor"] = t["background"]
        rcParams["axes.facecolor"] = t["background"]
        rcParams["savefig.facecolor"] = t["background"]
        rcParams["axes.edgecolor"] = t["grid"]
        rcParams["axes.labelcolor"] = t["foreground"]
        rcParams["xtick.color"] = t["foreground"]
        rcParams["ytick.color"] = t["foreground"]
        rcParams["text.color"] = t["foreground"]
        rcParams["grid.color"] = t["grid"]
        rcParams["legend.facecolor"] = t["background"]
        rcParams["legend.edgecolor"] = t["grid"]
        rcParams["axes.prop_cycle"] = cycler(color=list(t["series"]))
        rcParams["figure.dpi"] = 110
    except Exception:
        pass  # a theme problem must never stop a program from plotting


def _payload(fig) -> dict:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight", dpi=fig.dpi)
    width, height = fig.get_size_inches()
    title = None
    try:
        axes = fig.get_axes()
        if axes and axes[0].get_title():
            title = axes[0].get_title()
    except Exception:
        pass
    return {
        "kind": "figure",
        "format": "png",
        "data": base64.b64encode(buf.getvalue()).decode("ascii"),
        "width": int(width * fig.dpi),
        "height": int(height * fig.dpi),
        "title": title,
    }


def _emit(fig) -> None:
    out = sys.__stdout__ or sys.stdout
    try:
        text = MARK_START + json.dumps(_payload(fig)) + MARK_END
    except Exception as err:  # noqa: BLE001 - say so, and let the program go on
        print(f"SPAWN could not draw this chart: {err}", file=sys.stderr)
        return
    # What was printed before the chart must come before it.
    sys.stdout.flush()
    out.write(text)
    out.flush()


class FigureManagerSpawn(FigureManagerBase):
    def show(self) -> None:  # fig.show()
        fig = self.canvas.figure
        _emit(fig)
        # plt.show() usually follows fig.show(); the chart is on screen once.
        fig._spawn_shown = True


class FigureCanvasSpawn(FigureCanvasAgg):
    # Newer matplotlib asks the canvas which manager to make; older versions
    # read `FigureManager` from the backend class below.
    manager_class = FigureManagerSpawn


@_Backend.export
class _BackendSpawn(_Backend):
    FigureCanvas = FigureCanvasSpawn
    FigureManager = FigureManagerSpawn

    @staticmethod
    def show(*_args, **_kwargs) -> None:  # plt.show()
        for manager in Gcf.get_all_fig_managers():
            fig = manager.canvas.figure
            if not getattr(fig, "_spawn_shown", False):
                _emit(fig)
        # A window would be closed by now, and its figure with it. Without
        # this, a loop that plots and shows would draw every earlier chart
        # again each time round.
        Gcf.destroy_all()


_apply_theme()
