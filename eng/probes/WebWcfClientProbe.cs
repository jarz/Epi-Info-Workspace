using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using System.ServiceModel;
#if WEB_ENTER
using AuthenticatedClient = Epi.Web.MVC.DataServiceClient.AuthenticatedEWEDataServiceClient;
#else
using AuthenticatedClient = Epi.Web.MVC.DataServiceClient.AuthenticatedDataServiceClient;
#endif

internal static class WebWcfClientProbe
{
    private static int Main(string[] args)
    {
        int port;
        if (args.Length != 4 || !int.TryParse(args[3], out port))
        {
            Console.Error.WriteLine("Expected a survey ID, response ID, certificate thumbprint, and port.");
            return 1;
        }

        string key = Environment.GetEnvironmentVariable("EPI_SYNTHETIC_WCF_KEY");
        if (string.IsNullOrEmpty(key))
        {
            Console.Error.WriteLine("The synthetic WCF key is missing.");
            return 1;
        }

        string thumbprint = args[2];
        ServicePointManager.ServerCertificateValidationCallback =
            delegate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors errors)
            {
                var request = sender as HttpWebRequest;
                return request != null && request.RequestUri.Host == "localhost" &&
                    request.RequestUri.Port == port && certificate != null &&
                    string.Equals(certificate.GetCertHashString(), thumbprint, StringComparison.OrdinalIgnoreCase);
            };

        try
        {
            var client = new AuthenticatedClient("SyntheticDataService", key);
            try
            {
                if (!client.HasResponse(args[0], args[1]))
                    throw new InvalidOperationException("The seeded response was not found.");
                if (client.HasResponse(args[0], Guid.NewGuid().ToString()))
                    throw new InvalidOperationException("An unknown response was reported as present.");
                client.Close();
            }
            finally
            {
                if (client.State != CommunicationState.Closed) client.Abort();
            }
            Console.WriteLine("PASS: authenticated client reads seeded and missing responses through HTTPS WCF");

            var wrongKey = (key[0] == '0' ? "1" : "0") + key.Substring(1);
            var invalid = new AuthenticatedClient("SyntheticDataService", wrongKey);
            try
            {
                try
                {
                    invalid.HasResponse(args[0], args[1]);
                    throw new InvalidOperationException("An incorrect key was accepted.");
                }
                catch (FaultException ex)
                {
                    if (!ex.Message.Contains("Access denied.")) throw;
                }
            }
            finally
            {
                invalid.Abort();
            }
            Console.WriteLine("PASS: hosted WCF rejects the configured client with an incorrect key");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex);
            return 1;
        }
    }
}
