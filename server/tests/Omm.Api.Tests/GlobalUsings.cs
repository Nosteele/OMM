global using Xunit;
// Every test class shares one database, and the league tests run the whole ladder clock over it: run classes one at a time.
[assembly: CollectionBehavior(DisableTestParallelization = true)]
