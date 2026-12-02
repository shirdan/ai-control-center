using System.Windows.Forms;

namespace IndexingService;

public class HiddenContext : ApplicationContext
{
    private Form1 _form;

    public HiddenContext()
    {
        _form = new Form1();
    }
}