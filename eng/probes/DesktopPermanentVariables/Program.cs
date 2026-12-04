using System;
using System.IO;
using Epi;
using Epi.Core.EnterInterpreter;
using Epi.UnitTests.CheckCode;
using EpiInfo.Plugin;

internal static class Program
{
    private static void Require(bool condition, string message)
    {
        if (!condition)
        {
            throw new InvalidOperationException(message);
        }
    }

    private static EpiInterpreterParser CreateInterpreter(RecordingEnterHost host)
    {
        EpiInterpreterParser parser = new EpiInterpreterParser(host);
        parser.Host = host;
        return parser;
    }

    private static void RequireConfigurationPath(string path)
    {
        Require(string.Equals(Path.GetFullPath(Configuration.GetNewInstance().ConfigFilePath), path,
            StringComparison.OrdinalIgnoreCase), "The active configuration is not the disposable fixture.");
    }

    private static void Main()
    {
        string configurationPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "synthetic-config.xml");
        using (FileStream stream = new FileStream(configurationPath, FileMode.CreateNew, FileAccess.Write))
        using (StreamWriter writer = new StreamWriter(stream))
        {
            writer.Write("<Config><Version EpiInfoVersion=\"7\" ConfigVersion=\"");
            writer.Write(Configuration.CurrentSchemaVersion);
            writer.Write("\"/><Variables/></Config>");
        }

        Configuration.Load(configurationPath);
        RequireConfigurationPath(configurationPath);
        Require(Configuration.GetNewInstance().PermanentVariables.Count == 0, "Fixture must start empty.");

        RecordingEnterHost firstHost = new RecordingEnterHost();
        EpiInterpreterParser first = CreateInterpreter(firstHost);
        first.Execute("DefineVariables\r\nDEFINE PatientID PERMANENT TEXTINPUT\r\nEnd-DefineVariables\r\nField X\r\nAfter\r\nASSIGN PatientID = \"synthetic-id\"\r\nEnd-After\r\nEnd-Field\r\n");
        Require(!first.IsExecuteError, "Permanent-variable definition failed.");
        CheckCodeTestSupport.RunFieldAfter(first, "X");
        RequireConfigurationPath(configurationPath);
        Require(!firstHost.Assigned.ContainsKey("PatientID"), "Permanent variable was assigned as a form field.");
        Require(Configuration.GetNewInstance().PermanentVariables.Count == 1, "Expected one persisted variable.");
        Require(Configuration.GetNewInstance().PermanentVariables[0].DataValue == "synthetic-id", "Initial value was not persisted.");

        Configuration.Load(configurationPath);
        RecordingEnterHost secondHost = new RecordingEnterHost();
        EpiInterpreterParser second = CreateInterpreter(secondHost);
        EpiInfo.Plugin.IVariable loaded = second.RuleContext.CurrentScope.Resolve("PatientID");
        Require(loaded != null && loaded.VariableScope == VariableScope.Permanent && loaded.Expression == "synthetic-id",
            "A new interpreter did not restore the permanent variable.");
        second.Execute("Field X\r\nAfter\r\nASSIGN Copy = PatientID\r\nASSIGN PatientID = \"updated-id\"\r\nEnd-After\r\nEnd-Field\r\n");
        Require(!second.IsExecuteError, "Restored-variable check code failed.");
        CheckCodeTestSupport.RunFieldAfter(second, "X");
        Require((string)secondHost.Assigned["Copy"] == "synthetic-id", "Restored value was not readable.");
        Require(!secondHost.Assigned.ContainsKey("PatientID"), "Permanent variable was assigned as a form field.");
        RequireConfigurationPath(configurationPath);

        Configuration.Load(configurationPath);
        Require(Configuration.GetNewInstance().PermanentVariables.Count == 1, "Expected one persisted variable after update.");
        Require(Configuration.GetNewInstance().PermanentVariables[0].DataValue == "updated-id", "Updated value was not persisted.");
        Console.WriteLine("Passed: synthetic permanent-variable definition, reload, read and update.");
    }
}
